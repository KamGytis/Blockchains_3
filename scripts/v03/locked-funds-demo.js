// Atkuriamas bandymas: kas nutinka lėšoms, jei arbitras neišsprendžia ginčo.
// Paleidimas (vidiniame Hardhat tinkle):  npx hardhat run scripts/v03/locked-funds-demo.js
const { ethers, network } = require("hardhat");

async function tryCall(label, fn) {
  try { await (await fn()).wait(); console.log(`  ${label.padEnd(48)} ✔ pavyko`); return true; }
  catch (e) { console.log(`  ${label.padEnd(48)} ✘ ${e.reason || e.shortMessage || e.message.split("\n")[0]}`); return false; }
}

async function main() {
  const [owner, arbiter, renter] = await ethers.getSigners();
  const Rental = await ethers.getContractFactory("Rental");
  const r = await Rental.deploy(arbiter.address, "Dviratis", ethers.parseEther("0.01"), ethers.parseEther("0.1"));

  await r.connect(renter).reserve(3, { value: await r.quote(3) });
  await r.connect(owner).confirmHandover();
  await r.connect(renter).markReturned();
  await r.connect(owner).openDispute(ethers.parseEther("0.05"));
  console.log("Ginčas atidarytas. Arbitras NEREAGUOJA. Praeina 365 dienos...");
  await network.provider.send("evm_increaseTime", [365 * 24 * 3600]);
  await network.provider.send("evm_mine");

  const has = (name) => r.interface.fragments.some((f) => f.name === name);
  console.log("Bandymai atgauti lėšas:");
  await tryCall("savininkas: confirmReturn()", () => r.connect(owner).confirmReturn());
  await tryCall("nuomininkas: finalizeAfterTimeout()", () => r.connect(renter).finalizeAfterTimeout());
  await tryCall("savininkas: withdraw()", () => r.connect(owner).withdraw());
  await tryCall("nuomininkas: withdraw()", () => r.connect(renter).withdraw());
  if (has("finalizeDisputeAfterTimeout")) {
    await tryCall("nuomininkas: finalizeDisputeAfterTimeout()", () => r.connect(renter).finalizeDisputeAfterTimeout());
    await tryCall("savininkas: withdraw()", () => r.connect(owner).withdraw());
    await tryCall("nuomininkas: withdraw()", () => r.connect(renter).withdraw());
  } else {
    console.log("  finalizeDisputeAfterTimeout()                    – funkcijos nėra (v0.2)");
  }

  const st = ["Listed","Reserved","Active","Returned","Disputed","Completed","Cancelled"][Number(await r.state())];
  console.log(`Rezultatas: būsena ${st}, sutartyje liko ${ethers.formatEther(await ethers.provider.getBalance(r.target))} ETH`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
