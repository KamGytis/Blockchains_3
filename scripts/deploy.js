// Paskyros (Hardhat node):
//   #0 – savininkas (diegia sutartį)
//   #1 – arbitras
//   #2 – nuomininkas (rezervuoja per DApp)
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

async function main() {
  const [owner, arbiter, renter] = await ethers.getSigners();

  const itemName = "Kalnu dviratis";
  const pricePerDay = ethers.parseEther("0.01");
  const deposit = ethers.parseEther("0.1");

  const Rental = await ethers.getContractFactory("Rental");
  const rental = await Rental.connect(owner).deploy(arbiter.address, itemName, pricePerDay, deposit);
  await rental.waitForDeployment();

  const address = await rental.getAddress();
  const { chainId } = await ethers.provider.getNetwork();

  console.log(`Tinklas:      ${network.name} (chainId ${chainId})`);
  console.log(`Sutartis:     ${address}`);
  console.log(`Savininkas:   ${owner.address}`);
  console.log(`Arbitras:     ${arbiter.address}`);
  console.log(`Nuomininkas:  ${renter.address}`);

  const artifact = await hre.artifacts.readArtifact("Rental");
  const outDir = path.join(__dirname, "..", "frontend", "src");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, "contract.json"),
    JSON.stringify({ address, chainId: Number(chainId), abi: artifact.abi }, null, 2)
  );
  console.log("Adresas ir ABI įrašyti į frontend/src/contract.json");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
