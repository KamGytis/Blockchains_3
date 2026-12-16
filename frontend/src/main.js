import { ethers } from "ethers";
import contractInfo from "./contract.json"; // adresas + ABI
import "./style.css";

const EXPECTED_CHAIN_ID = contractInfo.chainId;
const STATE_NAMES = ["Listed", "Reserved", "Active", "Returned", "Disputed", "Completed", "Cancelled"];
const DAY = 24 * 60 * 60;
const GRACE_PERIOD = 1 * DAY;
const CONFIRM_PERIOD = 3 * DAY;
const DISPUTE_PERIOD = 7 * DAY;   // v0.3: tiek laiko arbitras turi išspręsti ginčą
const MAX_DAYS = 30;
// v0.3: vietiniame tinkle duomenis skaitom tiesiai iš Hardhat node, aplenkdami MetaMask talpyklą
const LOCAL_RPC = "http://127.0.0.1:8545";

const $ = (id) => document.getElementById(id);
const connectBtn = $("connectBtn");
const txStatusEl = $("txStatus");
const showAllEl = $("showAll");

const buttons = {};
for (const id of [
    "reserveBtn", "returnBtn", "finalizeBtn", "handoverBtn", "confirmReturnBtn",
    "claimDepositBtn", "disputeBtn", "resolveBtn", "cancelBtn", "withdrawBtn",
    "finalizeDisputeBtn",
]) {
    buttons[id] = $(id);
}

let provider;        // MetaMask – transakcijų pasirašymui
let signer;
let contract;        // sutartis su signer – transakcijoms
let reader;          // v0.3: skaitymui (Hardhat node tiesiogiai arba MetaMask kitame tinkle)
let readContract;    // v0.3: sutartis su reader – tik skaitymui
let busy = false;    // v0.3: kol vyksta transakcija, automatinis atnaujinimas nevykdomas
let ctx = null; // { d, me, role, state, pending, now }

function shortAddr(a) {
    return a.slice(0, 6) + "…" + a.slice(-4);
}

function formatTime(seconds) {
    return new Date(Number(seconds) * 1000).toLocaleString("lt-LT", {
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    });
}

function renderAddr(el, addr, me) {
    el.replaceChildren();
    if (!addr || addr === ethers.ZeroAddress) {
        el.textContent = "–";
        return;
    }
    const code = document.createElement("span");
    code.className = "addr";
    code.textContent = shortAddr(addr);
    code.title = addr;
    el.append(code);

    if (me && addr.toLowerCase() === me) {
        const you = document.createElement("span");
        you.className = "you";
        you.textContent = "jūs";
        el.append(you);
    }

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copy";
    copy.textContent = "Kopijuoti";
    copy.setAttribute("aria-label", "Kopijuoti adresą " + addr);
    copy.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(addr);
            copy.textContent = "Nukopijuota ✓";
        } catch {
            copy.textContent = "Nepavyko";
        }
        setTimeout(() => (copy.textContent = "Kopijuoti"), 1500);
    });
    el.append(copy);
}

function parseEth(text) {
    try {
        const v = ethers.parseEther(text.trim().replace(",", "."));
        return v >= 0n ? v : null;
    } catch {
        return null;
    }
}

async function refresh() {
    const d = await readContract.getDetails();
    const disputedAt = await readContract.disputedAt();
    const me = (await signer.getAddress()).toLowerCase();

    let role;
    if (me === d._owner.toLowerCase()) {
        role = "Savininkas";
    } else if (me === d._arbiter.toLowerCase()) {
        role = "Arbitras";
    } else if (me === d._renter.toLowerCase()) {
        role = "Nuomininkas";
    } else {
        role = "Svetimas";
    }
    $("role").textContent = role;

    const state = STATE_NAMES[Number(d._state)];
    $("itemName").textContent = d._itemName;
    $("price").textContent = ethers.formatEther(d._pricePerDay);
    $("deposit").textContent = ethers.formatEther(d._deposit);
    $("rentalDays").textContent = d._rentalDays.toString();
    $("state").textContent = state;
    $("state").dataset.state = state; // spalva pagal būseną (style.css)
    $("stateChip").textContent = state;
    $("dueTime").textContent = d._dueTime === 0n ? "–" : formatTime(d._dueTime);

    renderAddr($("owner"), d._owner, me);
    renderAddr($("renter"), d._renter, me);
    renderAddr($("arbiter"), d._arbiter, me);
    renderAddr($("account"), await signer.getAddress(), me);

    const pending = await readContract.pendingWithdrawals(me);
    $("pending").textContent = ethers.formatEther(pending);

    const now = (await reader.getBlock("latest")).timestamp;

    ctx = { d, disputedAt, me, role, state, pending, now };
    $("message").textContent = "";
    render();
}
function render() {
    renderStepper();
    renderNextStep();
    renderGroups();
    validateForms();
    updateButtons();
}

function renderStepper() {
    const items = [...$("stepper").children];
    const labels = ["Paskelbta", "Rezervuota", "Perduota", "Grąžinta", "Baigta"];
    const stepOf = { Listed: 0, Reserved: 1, Active: 2, Returned: 3, Disputed: 3, Completed: 4, Cancelled: 1 };
    const current = ctx ? stepOf[ctx.state] : -1;

    items.forEach((li, i) => {
        li.className = i < current ? "done" : i === current ? "current" : "";
        li.textContent = labels[i];
        li.removeAttribute("aria-current");
    });
    if (current >= 0) {
        items[current].setAttribute("aria-current", "step");
        if (ctx.state === "Disputed") { items[3].textContent = "Ginčas"; items[3].classList.add("warn"); }
        if (ctx.state === "Cancelled") { items[1].textContent = "Atšaukta"; items[1].classList.add("bad"); }
        if (ctx.state === "Completed") items[4].classList.add("done");
    }
}

function renderNextStep() {
    if (!ctx) return;
    const { d, role, state, pending } = ctx;
    const due = d._dueTime === 0n ? "" : formatTime(d._dueTime);
    const claimFrom = formatTime(Number(d._dueTime) + GRACE_PERIOD);
    const confirmUntil = formatTime(Number(d._returnedAt) + CONFIRM_PERIOD);
    const claimed = ethers.formatEther(d._claimedDamage);
    let text;

    if (role === "Svetimas" && (state === "Completed" || state === "Cancelled")) {
        text = "Ši nuoma jau baigta – jūs nebuvote jos dalyvis.";
    } else if (role === "Svetimas" && state !== "Listed") {
        text = "Daiktas jau išnuomotas – jūs nesate šios nuomos dalyvis.";
    } else if (state === "Listed") {
        text = {
            Svetimas: "Pasirinkite dienų skaičių ir rezervuokite. Užstatas bus grąžintas, jei daiktas grįš be žalos.",
            Savininkas: "Daiktas paskelbtas. Laukiama, kol kas nors jį rezervuos.",
            Arbitras: "Kol kas jūsų veiksmų nereikia – įsitrauksite tik kilus ginčui dėl žalos.",
        }[role];
    } else if (state === "Reserved") {
        text = {
            Savininkas: "Perduokite daiktą nuomininkui ir patvirtinkite perdavimą. Jei nenorite nuomoti – atmeskite rezervaciją.",
            Nuomininkas: "Laukiama, kol savininkas perduos daiktą. Kol to nepadarė, galite atšaukti ir atgauti visą sumą.",
            Arbitras: "Daiktas rezervuotas, laukiama perdavimo. Jūsų veiksmų nereikia.",
        }[role];
    } else if (state === "Active") {
        text = {
            Nuomininkas: `Naudokitės daiktu. Grąžinkite jį savininkui iki ${due} ir paspauskite „Grąžinau daiktą“.`,
            Savininkas: ctx.now > Number(d._dueTime) + GRACE_PERIOD
                ? `Nuomininkas negrąžino daikto laiku (terminas buvo ${due}). Galite pasiimti užstatą.`
                : `Daiktas pas nuomininką iki ${due}. Jei jis negrąžins, nuo ${claimFrom} galėsite pasiimti užstatą.`,
            Arbitras: "Nuoma vyksta. Jūsų veiksmų nereikia.",
        }[role];
    } else if (state === "Returned") {
        text = {
            Savininkas: `Patikrinkite daiktą: patvirtinkite grąžinimą arba pareikškite žalą (iki ${confirmUntil}).`,
            Nuomininkas: ctx.now > Number(d._returnedAt) + CONFIRM_PERIOD
                ? "Savininkas laiku nereagavo – galite užbaigti nuomą ir atgauti užstatą."
                : `Laukiama savininko patikros. Jei jis nereaguos iki ${confirmUntil}, galėsite užbaigti nuomą patys.`,
            Arbitras: "Daiktas grąžintas, laukiama savininko patikros.",
        }[role];
    } else if (state === "Disputed") {
        const disputeEnd = Number(ctx.disputedAt) + DISPUTE_PERIOD;
        const expired = ctx.now > disputeEnd;
        const until = formatTime(disputeEnd);
        text = {
            Arbitras: expired
                ? `Savininkas reikalauja ${claimed} ETH už žalą. Sprendimo terminas (${until}) praėjo – vis dar galite spręsti, kol šalys neužbaigė ginčo.`
                : `Savininkas reikalauja ${claimed} ETH už žalą. Nuspręskite, kiek iš to skirti savininkui (0–${claimed} ETH) iki ${until}.`,
            Savininkas: expired
                ? "Arbitras laiku nesprendė. Galite užbaigti ginčą: nuoma jums, visas užstatas grįš nuomininkui."
                : `Pareikalavote ${claimed} ETH. Ginčą sprendžia arbitras (iki ${until}).`,
            Nuomininkas: expired
                ? "Arbitras laiku nesprendė. Galite užbaigti ginčą ir atgauti visą užstatą."
                : `Savininkas reikalauja ${claimed} ETH iš užstato. Ginčą sprendžia arbitras (iki ${until}).`,
        }[role];
    } else {
        const ended = state === "Cancelled" ? "Rezervacija atšaukta." : "Nuoma baigta.";
        text = pending > 0n
            ? `${ended} Atsiimkite jums priklausančius ${ethers.formatEther(pending)} ETH.`
            : `${ended} Jums priklausančių lėšų neliko.`;
    }
    $("nextStep").textContent = text;
}

function renderGroups() {
    const showAll = showAllEl.checked;
    const role = ctx?.role;
    const listed = ctx?.state === "Listed";
    const visible = {
        // Svetimas gali tik rezervuoti, todėl bloką mato tik kol daiktas laisvas
        renter: role === "Nuomininkas" || (role === "Svetimas" && listed),
        owner: role === "Savininkas",
        arbiter: role === "Arbitras",
        common: !!ctx,
    };
    for (const g of document.querySelectorAll(".group")) {
        g.hidden = !(showAll || visible[g.dataset.group]);
    }
    $("reserveForm").hidden = !(showAll || listed);
}

const valid = { days: false, damage: false, award: false };

function validateForms() {
    if (!ctx) return;
    const { d } = ctx;

    const raw = $("daysInput").value;
    const days = Number(raw);
    valid.days = Number.isInteger(days) && days >= 1 && days <= MAX_DAYS;
    $("daysErr").textContent = valid.days ? "" : `Įveskite sveiką skaičių nuo 1 iki ${MAX_DAYS}.`;
    if (valid.days) {
        const rent = d._pricePerDay * BigInt(days);
        const total = rent + d._deposit;
        $("quote").textContent =
            `Mokėsite ${ethers.formatEther(total)} ETH = ${ethers.formatEther(rent)} nuoma + ` +
            `${ethers.formatEther(d._deposit)} užstatas (grąžinamas, jei daiktas grįš be žalos).`;
    } else {
        $("quote").textContent = "";
    }

    $("damageMax").textContent = `(daugiausia ${ethers.formatEther(d._deposit)})`;
    const damage = parseEth($("damageInput").value);
    valid.damage = damage !== null && damage > 0n && damage <= d._deposit;
    $("damageErr").textContent = valid.damage ? ""
        : damage === null ? "Įveskite sumą, pvz. 0.05."
            : `Žala turi būti didesnė už 0 ir ne didesnė už užstatą (${ethers.formatEther(d._deposit)} ETH).`;

    const claimed = d._claimedDamage;
    $("claimedInfo").textContent = claimed > 0n
        ? `Savininkas pareikalavo ${ethers.formatEther(claimed)} ETH. Likusi užstato dalis grįš nuomininkui.`
        : "Ginčo nėra.";
    const award = parseEth($("awardInput").value);
    valid.award = award !== null && award <= claimed;
    $("awardErr").textContent = valid.award || claimed === 0n ? ""
        : award === null ? "Įveskite sumą, pvz. 0.03."
            : `Negalima skirti daugiau nei pareikalauta (${ethers.formatEther(claimed)} ETH).`;
}

function updateButtons() {
    if (!ctx) return disableAllButtons();
    const { role, state, d, pending, now } = ctx;
    const claimAt = Number(d._dueTime) + GRACE_PERIOD;
    const finalizeAt = Number(d._returnedAt) + CONFIRM_PERIOD;
    const disputeEnd = Number(ctx.disputedAt) + DISPUTE_PERIOD;

    const allowed = {
        reserveBtn:       state === "Listed"   && role === "Svetimas" && valid.days,
        cancelBtn:        state === "Reserved" && (role === "Nuomininkas" || role === "Savininkas"),
        handoverBtn:      state === "Reserved" && role === "Savininkas",
        returnBtn:        state === "Active"   && role === "Nuomininkas",
        claimDepositBtn:  state === "Active"   && role === "Savininkas" && now > claimAt,
        confirmReturnBtn: state === "Returned" && role === "Savininkas",
        disputeBtn:       state === "Returned" && role === "Savininkas" && valid.damage,
        finalizeBtn:      state === "Returned" && role === "Nuomininkas" && now > finalizeAt,
        resolveBtn:       state === "Disputed" && role === "Arbitras" && valid.award,
        withdrawBtn:      pending > 0n,
        finalizeDisputeBtn: state === "Disputed" && (role === "Savininkas" || role === "Nuomininkas")
            && now > disputeEnd,
    };

    const showAll = showAllEl.checked;
    for (const [id, btn] of Object.entries(buttons)) {
        btn.disabled = !(showAll || allowed[id]);
    }

    $("claimHint").textContent = state === "Active" && role === "Savininkas"
        ? (now > claimAt ? " Terminas praėjo – galite pasiimti užstatą."
            : ` „Pasiimti užstatą“ bus galima nuo ${formatTime(claimAt)}, jei daiktas nebus grąžintas.`)
        : "";
    $("disputeHint").textContent = state === "Disputed" && (role === "Savininkas" || role === "Nuomininkas")
        ? (now > disputeEnd ? " Arbitras laiku nesprendė – galite užbaigti ginčą."
            : ` „Užbaigti ginčą“ bus galima nuo ${formatTime(disputeEnd)}, jei arbitras neišspręs.`)
        : "";
    $("finalizeHint").textContent = state === "Returned" && role === "Nuomininkas"
        ? (now > finalizeAt ? " Savininkas nereagavo – galite užbaigti nuomą ir atgauti užstatą."
            : ` „Užbaigti“ bus galima nuo ${formatTime(finalizeAt)}, jei savininkas nereaguos.`)
        : "";
}

function disableAllButtons() {
    for (const btn of Object.values(buttons)) btn.disabled = true;
}

async function sendTx(label, makeTx) {
    if (!contract) {
        setStatus("err", "Pirmiausia prisijunkite per MetaMask.");
        return;
    }

    busy = true;
    disableAllButtons();
    try {
        setStatus("", ` ${label}: patvirtinkite transakciją MetaMask'e…`);
        const tx = await makeTx();

        setStatus("", ` ${label}: laukiama patvirtinimo bloke… (${tx.hash.slice(0, 10)}…)`);
        const receipt = await tx.wait();

        setStatus("ok", ` ${label}: patvirtinta (blokas ${receipt.blockNumber}, gas ${receipt.gasUsed}).`);
    } catch (err) {
        console.error(err);
        setStatus("err", "Klaida – " + label + ": " + explainError(err));
    }

    busy = false;
    await safeRefresh();
}

// v0.3: atnaujinimo klaida nebėra nutylima – parodoma vartotojui
async function safeRefresh() {
    try {
        await refresh();
    } catch (err) {
        console.error(err);
        $("message").textContent = "Nepavyko nuskaityti sutarties duomenų: " + (err.shortMessage || err.message) +
            ". Patikrinkite, ar veikia Hardhat node ir ar sutartis įdiegta.";
    }
}

// v0.3: kai tinkle atsiranda naujas blokas (pvz. kitas dalyvis atliko veiksmą), puslapis atsinaujina pats
let refreshQueued = false;
async function onNewBlock() {
    if (busy || !readContract || refreshQueued) return;
    refreshQueued = true;
    await safeRefresh();
    refreshQueued = false;
}

function setStatus(kind, text) {
    txStatusEl.dataset.kind = kind;
    txStatusEl.textContent = text;
}
function explainError(err) {
    if (err.code === "ACTION_REJECTED" || err.code === 4001) {
        return "atšaukta piniginėje.";
    }
    if (err.reason) {
        return "sutartis atmetė – " + err.reason;
    }
    if (err.code === "CALL_EXCEPTION") {
        return "sutartis atmetė veiksmą.";
    }
    if (err.code === "INSUFFICIENT_FUNDS") {
        return "nepakanka ETH.";
    }
    if (err.code === "INVALID_ARGUMENT" || err.code === "NUMERIC_FAULT") {
        return "netinkama įvesta reikšmė.";
    }
    return err.shortMessage || err.message;
}

// Nuomininkas
function onReserve() {
    const days = $("daysInput").value;
    return sendTx("Rezervacija", async () => {
        const price = await contract.quote(days);
        return contract.reserve(days, { value: price });
    });
}
function onReturn() {
    return sendTx("Grąžinimas", () => contract.markReturned());
}
function onFinalize() {
    return sendTx("Užbaigimas po termino", () => contract.finalizeAfterTimeout());
}

// Savininkas
function onHandover() {
    return sendTx("Perdavimo patvirtinimas", () => contract.confirmHandover());
}
function onConfirmReturn() {
    return sendTx("Grąžinimo patvirtinimas", () => contract.confirmReturn());
}
function onClaimDeposit() {
    return sendTx("Užstato paėmimas", () => contract.claimDeposit());
}
function onDispute() {
    const value = $("damageInput").value.trim().replace(",", ".");
    return sendTx("Žalos pareiškimas", () => contract.openDispute(ethers.parseEther(value)));
}

// Arbitras
function onResolve() {
    const value = $("awardInput").value.trim().replace(",", ".");
    return sendTx("Ginčo sprendimas", () => contract.resolveDispute(ethers.parseEther(value)));
}

// Bendri
function onCancel() {
    return sendTx("Rezervacijos atšaukimas", () => contract.cancelReservation());
}
function onWithdraw() {
    return sendTx("Lėšų atsiėmimas", () => contract.withdraw());
}
function onFinalizeDispute() {
    return sendTx("Ginčo užbaigimas po termino", () => contract.finalizeDisputeAfterTimeout());
}


async function connect() {
    $("message").textContent = "";

    if (!window.ethereum) {
        $("message").textContent = "MetaMask nerastas. Įdiekite MetaMask plėtinį.";
        return;
    }

    try {
        provider = new ethers.BrowserProvider(window.ethereum);
        await provider.send("eth_requestAccounts", []);
        await setupAccount();
    } catch (err) {
        console.error(err);
        if (err.code === "ACTION_REJECTED" || err.code === 4001) {
            $("message").textContent = "Prisijungimas atmestas.";
        } else {
            $("message").textContent = "Klaida: " + (err.shortMessage || err.message);
        }
    }
}

async function setupAccount() {
    signer = await provider.getSigner();

    const network = await provider.getNetwork();
    const chainId = Number(network.chainId);
    $("network").textContent = chainId === 31337 ? "Hardhat Local" : `${network.name} (${chainId})`;

    if (chainId !== EXPECTED_CHAIN_ID) {
        $("networkWarning").style.display = "block";
        contract = undefined;
        ctx = null;
        $("account").textContent = await signer.getAddress();
        disableAllButtons();
        return;
    }

    $("networkWarning").style.display = "none";
    connectBtn.textContent = "Prisijungta ✓";

    contract = new ethers.Contract(contractInfo.address, contractInfo.abi, signer);

    // v0.3: atskiras skaitymo kanalas. MetaMask talpina eth_call rezultatus pagal bloko numerį,
    // todėl perkrovus Hardhat node (numeriai kartojasi) rodydavo senus duomenis.
    if (!reader) {
        reader = chainId === 31337 ? new ethers.JsonRpcProvider(LOCAL_RPC, chainId) : provider;
        reader.on("block", onNewBlock);
    }
    readContract = new ethers.Contract(contractInfo.address, contractInfo.abi, reader);
    await refresh();
}

function resetView() {
    contract = undefined;
    readContract = undefined;
    ctx = null;
    $("account").textContent = "neprisijungta";
    $("role").textContent = "–";
    $("stateChip").textContent = "–";
    $("nextStep").textContent = "Prisijunkite per MetaMask, kad matytumėte nuomos būseną ir savo veiksmus.";
    connectBtn.textContent = "Prisijungti per MetaMask";
    renderStepper();
    renderGroups();
    disableAllButtons();
}

if (window.ethereum) {
    window.ethereum.on("accountsChanged", async (accounts) => {
        setStatus("", "");
        if (accounts.length === 0) {
            resetView();
            return;
        }
        if (!provider) return;
        try {
            $("message").textContent = "";
            await setupAccount();
        } catch (err) {
            console.error(err);
            $("message").textContent = "Klaida: " + (err.shortMessage || err.message);
        }
    });
    window.ethereum.on("chainChanged", () => window.location.reload());
}

connectBtn.addEventListener("click", connect);
buttons.reserveBtn.addEventListener("click", onReserve);
buttons.returnBtn.addEventListener("click", onReturn);
buttons.finalizeBtn.addEventListener("click", onFinalize);
buttons.handoverBtn.addEventListener("click", onHandover);
buttons.confirmReturnBtn.addEventListener("click", onConfirmReturn);
buttons.claimDepositBtn.addEventListener("click", onClaimDeposit);
buttons.disputeBtn.addEventListener("click", onDispute);
buttons.resolveBtn.addEventListener("click", onResolve);
buttons.cancelBtn.addEventListener("click", onCancel);
buttons.withdrawBtn.addEventListener("click", onWithdraw);
buttons.finalizeDisputeBtn.addEventListener("click", onFinalizeDispute);

for (const id of ["daysInput", "damageInput", "awardInput"]) {
    $(id).addEventListener("input", () => {
        if (!ctx) return;
        validateForms();
        updateButtons();
    });
}

showAllEl.addEventListener("change", () => {
    renderGroups();
    updateButtons();
});

// Pradinė būsena (neprisijungus)
resetView();