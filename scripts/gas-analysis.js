// Paleidimas (kol veikia `npx hardhat node`):
//   npx hardhat run scripts/gas-analysis.js --network localhost

const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const fmt = (n) => Number(n).toLocaleString("lt-LT");
const eth = (wei) => ethers.formatEther(wei);
const gwei = (wei) => ethers.formatUnits(wei, "gwei");

async function main() {
  const [owner, arbiter, renter, renter2] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  const rows = [];

  async function record(label, fn, changes, txPromise) {
    const tx = await txPromise;
    const rc = await tx.wait();
    const fee = rc.gasUsed * rc.gasPrice; // ethers v6: receipt.gasPrice = effectiveGasPrice
    rows.push({
      label, fn, changes,
      hash: rc.hash, block: rc.blockNumber,
      gasLimit: tx.gasLimit, gasUsed: rc.gasUsed, price: rc.gasPrice,
      fee, value: tx.value,
    });
    return rc;
  }

  const Rental = await ethers.getContractFactory("Rental");
  const r = await Rental.connect(owner).deploy(
    arbiter.address, "Kalnu dviratis", ethers.parseEther("0.01"), ethers.parseEther("0.1")
  );
  const deployRc = await r.deploymentTransaction().wait();
  rows.push({
    label: "Sutarties diegimas", fn: "constructor(...)",
    changes: "Įrašomas sutarties kodas; owner/arbiter (immutable – kode), itemName, pricePerDay, deposit, state",
    hash: deployRc.hash, block: deployRc.blockNumber,
    gasLimit: r.deploymentTransaction().gasLimit, gasUsed: deployRc.gasUsed, price: deployRc.gasPrice,
    fee: deployRc.gasUsed * deployRc.gasPrice, value: 0n,
  });

  const days = 3n;
  const price = await r.quote(days);
  const renterBalBefore = await ethers.provider.getBalance(renter.address);
  await record("Rezervacija", "reserve(3)",
    "renter, rentalDays, rentPaid, depositHeld: 0 → reikšmė (4 naujos saugyklos vietos); state; gauna ETH",
    r.connect(renter).reserve(days, { value: price }));
  const renterBalAfter = await ethers.provider.getBalance(renter.address);
  await record("Perdavimo patvirtinimas", "confirmHandover()",
    "startTime, dueTime: 0 → reikšmė (2 naujos vietos); state",
    r.connect(owner).confirmHandover());
  await record("Grąžinimas", "markReturned()",
    "returnedAt: 0 → reikšmė (1 nauja vieta); state",
    r.connect(renter).markReturned());
  await record("Žalos pareiškimas", "openDispute(0.05 ETH)",
    "claimedDamage, disputedAt: 0 → reikšmė (2 naujos vietos); state",
    r.connect(owner).openDispute(ethers.parseEther("0.05")));
  await record("Ginčo sprendimas", "resolveDispute(0.03 ETH)",
    "rentPaid, depositHeld: reikšmė → 0 (grąžinama dalis gas); pendingWithdrawals[owner], [renter]: 0 → reikšmė; state",
    r.connect(arbiter).resolveDispute(ethers.parseEther("0.03")));
  await record("Lėšų atsiėmimas (savininkas)", "withdraw()",
    "pendingWithdrawals[owner]: reikšmė → 0; ETH pervedimas savininkui",
    r.connect(owner).withdraw());
  await record("Lėšų atsiėmimas (nuomininkas)", "withdraw()",
    "pendingWithdrawals[renter]: reikšmė → 0; ETH pervedimas nuomininkui",
    r.connect(renter).withdraw());

  const r2 = await Rental.connect(owner).deploy(
    arbiter.address, "Kalnu dviratis", ethers.parseEther("0.01"), ethers.parseEther("0.1")
  );
  await r2.waitForDeployment();
  await r2.connect(renter2).reserve(days, { value: price });
  await record("Rezervacijos atšaukimas", "cancelReservation()",
    "rentPaid, depositHeld: reikšmė → 0; pendingWithdrawals[renter]: 0 → reikšmė; state",
    r2.connect(renter2).cancelReservation());

  const res = rows.find((x) => x.fn.startsWith("reserve"));

  const data = r.interface.encodeFunctionData("getDetails");
  const blockBefore = await ethers.provider.getBlockNumber();
  const balBefore = await ethers.provider.getBalance(renter.address);
  const raw = await ethers.provider.call({ to: r.target, data, from: renter.address });
  const decoded = r.interface.decodeFunctionResult("getDetails", raw);
  const estimate = await ethers.provider.estimateGas({ to: r.target, data, from: renter.address });
  const blockAfter = await ethers.provider.getBlockNumber();
  const balAfter = await ethers.provider.getBalance(renter.address);
  const states = ["Listed", "Reserved", "Active", "Returned", "Disputed", "Completed", "Cancelled"];

  console.log(`Tinklas: ${network.name} (chainId ${chainId})`);
  console.log(`Sutartis (A): ${r.target}`);
  console.log("");
  console.table(rows.map((x) => ({
    Veiksmas: x.label, Funkcija: x.fn, Blokas: x.block,
    gasLimit: x.gasLimit.toString(), gasUsed: x.gasUsed.toString(),
    "effectiveGasPrice (gwei)": gwei(x.price), "Mokestis (ETH)": eth(x.fee), "value (ETH)": eth(x.value),
  })));
  console.log("\neth_call getDetails():");
  console.log(`  blokas prieš / po: ${blockBefore} / ${blockAfter}`);
  console.log(`  balansas prieš / po: ${eth(balBefore)} / ${eth(balAfter)}`);
  console.log(`  grąžinta būsena: ${states[Number(decoded._state)]}, daiktas: ${decoded._itemName}`);
  console.log(`  estimateGas (kiek kainuotų, jei būtų transakcija): ${estimate}`);

  const md = [];
  md.push("# Gas analizės rezultatai (sugeneruota)");
  md.push("");
  md.push(`Sugeneravo \`scripts/gas-analysis.js\` · ${new Date().toISOString()}`);
  md.push("");
  md.push(`| | |\n|---|---|\n| Tinklas | ${network.name} (chain ID ${chainId}) |\n| Sutartis (A scenarijus) | \`${r.target}\` |\n| Kainos | 0.01 ETH/d., užstatas 0.1 ETH, nuoma ${days} d. |`);
  md.push("");
  md.push("| Veiksmas | Funkcija | Kokius duomenis keičia | Blokas | gasLimit | **gasUsed** | effectiveGasPrice (gwei) | Mokestis (ETH) | value (ETH) |");
  md.push("|---|---|---|---|---|---|---|---|---|");
  for (const x of rows) {
    md.push(`| ${x.label} | \`${x.fn}\` | ${x.changes} | ${x.block} | ${fmt(x.gasLimit)} | **${fmt(x.gasUsed)}** | ${gwei(x.price)} | ${eth(x.fee)} | ${eth(x.value)} |`);
  }
  md.push("");
  md.push("## Mokesčio pavyzdys – rezervacija");
  md.push("");
  md.push("```");
  md.push(`gasUsed              = ${res.gasUsed}`);
  md.push(`effectiveGasPrice    = ${res.price} wei (${gwei(res.price)} gwei)`);
  md.push(`mokestis             = gasUsed × effectiveGasPrice = ${res.fee} wei = ${eth(res.fee)} ETH`);
  md.push(`pervedama suma value = ${res.value} wei = ${eth(res.value)} ETH`);
  md.push(`iš viso nurašyta     = ${eth(res.value + res.fee)} ETH`);
  md.push(`balanso pokytis      = ${eth(renterBalBefore - renterBalAfter)} ETH (išmatuota prieš ir po transakcijos)`);
  md.push("```");
  md.push("");
  md.push("## eth_call – getDetails()");
  md.push("");
  md.push(`| | Prieš | Po |\n|---|---|---|\n| Bloko numeris | ${blockBefore} | ${blockAfter} |\n| Nuomininko balansas (ETH) | ${eth(balBefore)} | ${eth(balAfter)} |`);
  md.push("");
  md.push(`Grąžinta: būsena **${states[Number(decoded._state)]}**, daiktas „${decoded._itemName}“. ` +
    `\`estimateGas\` tam pačiam kvietimui: **${estimate}** gas – tiek kainuotų, jei tai būtų transakcija, bet už \`eth_call\` nemokama.`);
  md.push("");

  const out = path.join(__dirname, "..", "docs", "gas-rezultatai.md");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, md.join("\n"));
  console.log(`\nRezultatai įrašyti į ${path.relative(process.cwd(), out)}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
