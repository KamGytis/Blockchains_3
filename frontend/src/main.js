import { ethers } from "ethers";
import contractInfo from "./contract.json"; // adresas + ABI

// Tinklas, kuriame įdiegta sutartis (Hardhat = 31337)
const EXPECTED_CHAIN_ID = contractInfo.chainId;
const STATE_NAMES = ["Listed", "Reserved", "Active", "Returned", "Disputed", "Completed", "Cancelled"];

const connectBtn = document.getElementById("connectBtn");
const accountEl = document.getElementById("account");
const networkEl = document.getElementById("network");
const networkWarningEl = document.getElementById("networkWarning");
const messageEl = document.getElementById("message");

let provider;
let signer;
let contract;

async function refresh() {


    const d = await contract.getDetails();
    console.log(d);
    document.getElementById("price").textContent = ethers.formatEther(d._pricePerDay);
    document.getElementById("rentalDays").textContent = d._rentalDays.toString();
    document.getElementById("owner").textContent = d._owner;
    document.getElementById("arbiter").textContent = d._arbiter;
    document.getElementById("state").textContent = STATE_NAMES[Number(d._state)];
    document.getElementById("itemName").textContent = d._itemName;
    document.getElementById("deposit").textContent = ethers.formatEther(d._deposit);

    if (d._renter === ethers.ZeroAddress) {
        document.getElementById("renter").textContent = "–";
    } else {
        document.getElementById("renter").textContent = d._renter;
    }

    if (d._dueTime === 0n){
        document.getElementById("dueTime").textContent = "-";
    }
    else {
        document.getElementById("dueTime").textContent = new Date(Number(d._dueTime) * 1000).toLocaleString();
    }
}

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

        contract = new ethers.Contract(contractInfo.address, contractInfo.abi, signer);
        await refresh();

        const network = await provider.getNetwork();
        const chainId = Number(network.chainId);

        accountEl.textContent = address;
        networkEl.textContent = `${network.name} (chain ID ${chainId})`;

        if (chainId !== EXPECTED_CHAIN_ID) {
            networkWarningEl.style.display = "block";
        } else {
            networkWarningEl.style.display = "none";
            connectBtn.textContent = "Prisijungta ✓";
        }

        console.log("Sutarties adresas:", contractInfo.address);
    } catch (err) {
        console.error(err);
        if (err.code === "ACTION_REJECTED" || err.code === 4001) {
            messageEl.textContent = "Prisijungimas atmestas.";
        } else {
            messageEl.textContent = "Klaida: " + (err.shortMessage || err.message);
        }
    }
}


connectBtn.addEventListener("click", connect);