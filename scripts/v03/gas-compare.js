// Išmatuoja gasUsed kiekvienam veiksmui (naudojama v0.2 ir v0.3 palyginimui)
const { ethers, network } = require("hardhat");
async function main() {
  const [owner, arbiter, renter] = await ethers.getSigners();
  const F = await ethers.getContractFactory("Rental");
  const r = await F.deploy(arbiter.address, "Dviratis", ethers.parseEther("0.01"), ethers.parseEther("0.1"));
  const dep = await r.deploymentTransaction().wait();
  const g = async (n, p) => console.log(`${n.padEnd(22)} ${(await (await p).wait()).gasUsed}`);
  console.log(`${"deploy".padEnd(22)} ${dep.gasUsed}`);
  await g("reserve", r.connect(renter).reserve(3, { value: await r.quote(3) }));
  await g("confirmHandover", r.connect(owner).confirmHandover());
  await g("markReturned", r.connect(renter).markReturned());
  await g("openDispute", r.connect(owner).openDispute(ethers.parseEther("0.05")));
  await g("resolveDispute", r.connect(arbiter).resolveDispute(ethers.parseEther("0.03")));
  await g("withdraw", r.connect(owner).withdraw());
}
main();
