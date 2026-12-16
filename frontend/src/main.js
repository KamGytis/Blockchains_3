import { ethers } from "ethers";
import contractInfo from "./contract.json"; // adresas + ABI

// Tinklas, kuriame įdiegta sutartis (Hardhat = 31337)
const EXPECTED_CHAIN_ID = contractInfo.chainId;
const STATE_NAMES = ["Listed", "Reserved", "Active", "Returned", "Disputed", "Completed", "Cancelled"];
const DAY = 24 * 60 * 60;
const GRACE_PERIOD = 1 * DAY;
const CONFIRM_PERIOD = 3 * DAY;

const connectBtn = document.getElementById("connectBtn");
const reserveBtn = document.getElementById("reserveBtn");
const accountEl = document.getElementById("account");
const networkEl = document.getElementById("network");
const networkWarningEl = document.getElementById("networkWarning");
const messageEl = document.getElementById("message");
const txStatusEl = document.getElementById("txStatus");
const showAllEl = document.getElementById("showAll");

const buttons = {};
for (const id of [
    "reserveBtn", "returnBtn", "finalizeBtn", "handoverBtn", "confirmReturnBtn",
    "claimDepositBtn", "disputeBtn", "resolveBtn", "cancelBtn", "withdrawBtn",
]) {
    buttons[id] = document.getElementById(id);
}

let provider;
let signer;
let contract;

async function connect() {
    messageEl.textContent = "";

    if (!window.ethereum) {
        messageEl.textContent = "MetaMask nerastas. Įdiekite MetaMask plėtinį.";
        return;
    }

    try {
        provider = new ethers.BrowserProvider(window.ethereum);
        await provider.send("eth_requestAccounts", []);

        signer = await provider.getSigner();
        const address = await signer.getAddress();

        const network = await provider.getNetwork();
        const chainId = Number(network.chainId);

        accountEl.textContent = address;
        networkEl.textContent = chainId === 31337
            ? `Hardhat Local (chain ID ${chainId})`
            : `${network.name} (chain ID ${chainId})`;

        if (chainId !== EXPECTED_CHAIN_ID) {
            // Netinkamame tinkle sutarties nėra – nieko neskaitom
            networkWarningEl.style.display = "block";
        } else {
            networkWarningEl.style.display = "none";
            connectBtn.textContent = "Prisijungta ✓";

            contract = new ethers.Contract(contractInfo.address, contractInfo.abi, signer);
            await refresh();
        }
    } catch (err) {
        console.error(err);
        if (err.code === "ACTION_REJECTED" || err.code === 4001) {
            messageEl.textContent = "Prisijungimas atmestas.";
        } else {
            messageEl.textContent = "Klaida: " + (err.shortMessage || err.message);
        }
    }
}

async function refresh() {
    const d = await contract.getDetails();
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
    document.getElementById("role").textContent = role;

    // Nuomos duomenys
    document.getElementById("itemName").textContent = d._itemName;
    document.getElementById("price").textContent = ethers.formatEther(d._pricePerDay);
    document.getElementById("deposit").textContent = ethers.formatEther(d._deposit);
    document.getElementById("rentalDays").textContent = d._rentalDays.toString();
    document.getElementById("state").textContent = STATE_NAMES[Number(d._state)];
    document.getElementById("owner").textContent = d._owner;
    document.getElementById("arbiter").textContent = d._arbiter;

    if (d._renter === ethers.ZeroAddress) {
        document.getElementById("renter").textContent = "–";
    } else {
        document.getElementById("renter").textContent = d._renter;
    }

    if (d._dueTime === 0n) {
        document.getElementById("dueTime").textContent = "–";
    } else {
        document.getElementById("dueTime").textContent = new Date(Number(d._dueTime) * 1000).toLocaleString();
    }
    const pending = await contract.pendingWithdrawals(me);
    document.getElementById("pending").textContent = ethers.formatEther(pending);

    const block = await provider.getBlock("latest");
    const now = block.timestamp;

    updateButtons(role, STATE_NAMES[Number(d._state)], d, pending, now);
}

//Nuomininkas
async function onReserve() {
    const days = document.getElementById("daysInput").value;
    const price = await contract.quote(days);
    const tx = await contract.reserve(days, { value: price });
    await tx.wait();
    await refresh();
}

async function onReturn() {
    const tx = await contract.markReturned();
    await tx.wait();
    await refresh();
}

async function onFinalize() {
    const tx = await contract.finalizeAfterTimeout();
    await tx.wait();
    await refresh();
}

//Savininkas
async function onHandover() {
    const tx = await contract.confirmHandover();
    await tx.wait();
    await refresh();
}

async function onConfirmReturn() {
    const tx = await contract.confirmReturn();
    await tx.wait();
    await refresh();
}

async function onClaimDeposit() {
    const tx = await contract.claimDeposit();
    await tx.wait();
    await refresh();
}

async function onDispute() {
    const damage = ethers.parseEther(document.getElementById("damageInput").value);
    const tx = await contract.openDispute(damage);
    await tx.wait();
    await refresh();
}

// Arbitras
async function onResolve() {
    const award = ethers.parseEther(document.getElementById("awardInput").value);
    const tx = await contract.resolveDispute(award);
    await tx.wait();
    await refresh();
}

// Bendros
async function onCancel() {
    const tx = await contract.cancelReservation();
    await tx.wait();
    await refresh();
}

async function onWithdraw() {
    const tx = await contract.withdraw();
    await tx.wait();
    await refresh();
}

function updateButtons(role, state, d, pending, now) {
    const allowed = {
        reserveBtn:       state === "Listed"   && role === "Svetimas",
        cancelBtn:        state === "Reserved" && (role === "Nuomininkas" || role === "Savininkas"),
        handoverBtn:      state === "Reserved" && role === "Savininkas",
        returnBtn:        state === "Active"   && role === "Nuomininkas",
        claimDepositBtn:  state === "Active"   && role === "Savininkas"
            && now > Number(d._dueTime) + GRACE_PERIOD,
        confirmReturnBtn: state === "Returned" && role === "Savininkas",
        disputeBtn:       state === "Returned" && role === "Savininkas",
        finalizeBtn:      state === "Returned" && role === "Nuomininkas"
            && now > Number(d._returnedAt) + CONFIRM_PERIOD,
        resolveBtn:       state === "Disputed" && role === "Arbitras",
        withdrawBtn:      pending > 0n,
    };

    const showAll = showAllEl.checked;
    for (const [id, btn] of Object.entries(buttons)) {
        btn.disabled = !(showAll || allowed[id]);
    }
}
function disableAllButtons() {
    for (const btn of Object.values(buttons)) btn.disabled = true;
}

async function sendTx(label, makeTx) {
    if (!contract) {
        txStatusEl.textContent = "Pirmiausia prisijunkite per MetaMask.";
        return;
    }

    disableAllButtons(); // kad nebūtų paspausta du kartus
    try {
        txStatusEl.textContent = `palaukite ${label}: patvirtinkite transakciją MetaMask'e…`;
        const tx = await makeTx();

        txStatusEl.textContent = `palaukite ${label}: laukiama patvirtinimo bloke… (${tx.hash.slice(0, 10)}…)`;
        const receipt = await tx.wait();

        txStatusEl.textContent = `pavyko ${label}: patvirtinta (blokas ${receipt.blockNumber}, gas ${receipt.gasUsed}).`;
    } catch (err) {
        console.error(err);
        txStatusEl.textContent = "Nepavuko " + label + ": " + explainError(err);
    }

    try {
        await refresh();
    } catch (err) {
        console.error(err);
    }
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


async function setupAccount() {
    signer = await provider.getSigner();
    const address = await signer.getAddress();

    const network = await provider.getNetwork();
    const chainId = Number(network.chainId);

    accountEl.textContent = address;
    networkEl.textContent = chainId === 31337
        ? `Hardhat Local (chain ID ${chainId})`
        : `${network.name} (chain ID ${chainId})`;

    if (chainId !== EXPECTED_CHAIN_ID) {
        networkWarningEl.style.display = "block";
        contract = undefined;
        disableAllButtons();
        return;
    }

    networkWarningEl.style.display = "none";
    connectBtn.textContent = "Prisijungta ✓";

    contract = new ethers.Contract(contractInfo.address, contractInfo.abi, signer);
    await refresh();
}

if (window.ethereum) {
    window.ethereum.on("accountsChanged", async (accounts) => {
        txStatusEl.textContent = "";
        if (accounts.length === 0) {
            contract = undefined;
            accountEl.textContent = "neprisijungta";
            document.getElementById("role").textContent = "–";
            connectBtn.textContent = "Prisijungti per MetaMask";
            disableAllButtons();
            return;
        }
        if (!provider) return;
        try {
            messageEl.textContent = "Paskyra pakeista.";
            await setupAccount();
        } catch (err) {
            console.error(err);
            messageEl.textContent = "Klaida: " + (err.shortMessage || err.message);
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

showAllEl.addEventListener("change", () => {
    if (contract) refresh();
});

disableAllButtons();
