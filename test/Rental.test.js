const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

const State = {
  Listed: 0n, Reserved: 1n, Active: 2n, Returned: 3n,
  Disputed: 4n, Completed: 5n, Cancelled: 6n,
};

const DAY = 24 * 60 * 60;
const PRICE = ethers.parseEther("0.01"); // už dieną
const DEPOSIT = ethers.parseEther("0.1");
const DAYS = 3n;
const TOTAL = PRICE * DAYS + DEPOSIT;
const RENT = PRICE * DAYS;

describe("Rental", function () {
  async function deployFixture() {
    const [owner, arbiter, renter, stranger] = await ethers.getSigners();
    const Rental = await ethers.getContractFactory("Rental");
    const rental = await Rental.deploy(arbiter.address, "Dviratis", PRICE, DEPOSIT);
    return { rental, owner, arbiter, renter, stranger };
  }

  async function reservedFixture() {
    const f = await deployFixture();
    await f.rental.connect(f.renter).reserve(DAYS, { value: TOTAL });
    return f;
  }

  async function activeFixture() {
    const f = await reservedFixture();
    await f.rental.connect(f.owner).confirmHandover();
    return f;
  }

  async function returnedFixture() {
    const f = await activeFixture();
    await f.rental.connect(f.renter).markReturned();
    return f;
  }

  // ----------------------------------------------------------------
  describe("Diegimas", function () {
    it("nustato pradinius duomenis", async function () {
      const { rental, owner, arbiter } = await loadFixture(deployFixture);
      expect(await rental.owner()).to.equal(owner.address);
      expect(await rental.arbiter()).to.equal(arbiter.address);
      expect(await rental.itemName()).to.equal("Dviratis");
      expect(await rental.pricePerDay()).to.equal(PRICE);
      expect(await rental.deposit()).to.equal(DEPOSIT);
      expect(await rental.state()).to.equal(State.Listed);
      expect(await rental.quote(DAYS)).to.equal(TOTAL);
    });

    it("neleidžia savininkui būti arbitru", async function () {
      const [owner] = await ethers.getSigners();
      const Rental = await ethers.getContractFactory("Rental");
      await expect(Rental.deploy(owner.address, "X", PRICE, DEPOSIT))
          .to.be.revertedWith("Arbitras negali buti savininkas");
    });
  });

  // ----------------------------------------------------------------
  describe("Sėkminga eiga", function () {
    it("rezervacija → perdavimas → grąžinimas → patvirtinimas → atsiėmimas", async function () {
      const { rental, owner, renter } = await loadFixture(deployFixture);

      await expect(rental.connect(renter).reserve(DAYS, { value: TOTAL }))
          .to.emit(rental, "Reserved").withArgs(renter.address, DAYS, RENT, DEPOSIT);
      expect(await rental.state()).to.equal(State.Reserved);
      expect(await ethers.provider.getBalance(rental.target)).to.equal(TOTAL);

      await expect(rental.connect(owner).confirmHandover()).to.emit(rental, "HandedOver");
      expect(await rental.state()).to.equal(State.Active);

      await expect(rental.connect(renter).markReturned())
          .to.emit(rental, "MarkedReturned").withArgs(await time.latest() + 1, false);
      expect(await rental.state()).to.equal(State.Returned);

      await expect(rental.connect(owner).confirmReturn())
          .to.emit(rental, "ReturnConfirmed").withArgs(RENT, DEPOSIT);
      expect(await rental.state()).to.equal(State.Completed);

      expect(await rental.pendingWithdrawals(owner.address)).to.equal(RENT);
      expect(await rental.pendingWithdrawals(renter.address)).to.equal(DEPOSIT);

      await expect(rental.connect(owner).withdraw())
          .to.changeEtherBalances([owner, rental], [RENT, -RENT]);
      await expect(rental.connect(renter).withdraw())
          .to.changeEtherBalances([renter, rental], [DEPOSIT, -DEPOSIT]);

      expect(await ethers.provider.getBalance(rental.target)).to.equal(0n);
    });
  });

  // ----------------------------------------------------------------
  describe("Teisės", function () {
    it("tik savininkas gali patvirtinti perdavimą", async function () {
      const { rental, renter, stranger } = await loadFixture(reservedFixture);
      await expect(rental.connect(renter).confirmHandover()).to.be.revertedWith("Tik savininkas");
      await expect(rental.connect(stranger).confirmHandover()).to.be.revertedWith("Tik savininkas");
    });

    it("svetimas adresas negali pažymėti grąžinimo", async function () {
      const { rental, stranger, owner } = await loadFixture(activeFixture);
      await expect(rental.connect(stranger).markReturned()).to.be.revertedWith("Tik nuomininkas");
      await expect(rental.connect(owner).markReturned()).to.be.revertedWith("Tik nuomininkas");
      expect(await rental.state()).to.equal(State.Active);
    });

    it("tik savininkas gali patvirtinti grąžinimą arba pradėti ginčą", async function () {
      const { rental, renter, stranger } = await loadFixture(returnedFixture);
      await expect(rental.connect(renter).confirmReturn()).to.be.revertedWith("Tik savininkas");
      await expect(rental.connect(stranger).openDispute(1)).to.be.revertedWith("Tik savininkas");
    });

    it("tik arbitras sprendžia ginčą", async function () {
      const { rental, owner, renter } = await loadFixture(returnedFixture);
      await rental.connect(owner).openDispute(DEPOSIT / 2n);
      await expect(rental.connect(owner).resolveDispute(0)).to.be.revertedWith("Tik arbitras");
      await expect(rental.connect(renter).resolveDispute(0)).to.be.revertedWith("Tik arbitras");
    });

    it("savininkas ir arbitras negali nuomotis", async function () {
      const { rental, owner, arbiter } = await loadFixture(deployFixture);
      await expect(rental.connect(owner).reserve(DAYS, { value: TOTAL }))
          .to.be.revertedWith("Savininkas negali nuomotis");
      await expect(rental.connect(arbiter).reserve(DAYS, { value: TOTAL }))
          .to.be.revertedWith("Arbitras negali nuomotis");
    });

    it("svetimas negali atšaukti rezervacijos", async function () {
      const { rental, stranger } = await loadFixture(reservedFixture);
      await expect(rental.connect(stranger).cancelReservation())
          .to.be.revertedWith("Tik nuomininkas arba savininkas");
    });
  });

  // ----------------------------------------------------------------
  describe("Netinkami duomenys ir veiksmų tvarka", function () {
    it("atmeta netinkamą sumą ir netinkamą dienų skaičių", async function () {
      const { rental, renter } = await loadFixture(deployFixture);
      await expect(rental.connect(renter).reserve(DAYS, { value: TOTAL - 1n }))
          .to.be.revertedWith("Netinkama suma");
      await expect(rental.connect(renter).reserve(DAYS, { value: TOTAL + 1n }))
          .to.be.revertedWith("Netinkama suma");
      await expect(rental.connect(renter).reserve(0, { value: DEPOSIT }))
          .to.be.revertedWith("Netinkamas dienu skaicius");
      await expect(rental.connect(renter).reserve(31, { value: PRICE * 31n + DEPOSIT }))
          .to.be.revertedWith("Netinkamas dienu skaicius");
      expect(await rental.state()).to.equal(State.Listed);
      expect(await rental.renter()).to.equal(ethers.ZeroAddress);
    });

    it("negalima rezervuoti antrą kartą", async function () {
      const { rental, stranger } = await loadFixture(reservedFixture);
      await expect(rental.connect(stranger).reserve(DAYS, { value: TOTAL }))
          .to.be.revertedWith("Netinkama busena");
    });

    it("negalima grąžinti, kol daiktas neperduotas", async function () {
      const { rental, renter } = await loadFixture(reservedFixture);
      await expect(rental.connect(renter).markReturned()).to.be.revertedWith("Netinkama busena");
    });

    it("negalima patvirtinti grąžinimo, kol nuomininkas jo nepažymėjo", async function () {
      const { rental, owner } = await loadFixture(activeFixture);
      await expect(rental.connect(owner).confirmReturn()).to.be.revertedWith("Netinkama busena");
    });

    it("sąlygas galima keisti tik kol niekas nerezervavo", async function () {
      const { rental, owner } = await loadFixture(reservedFixture);
      await expect(rental.connect(owner).updateTerms(1, 1)).to.be.revertedWith("Netinkama busena");
    });

    it("žala negali viršyti užstato", async function () {
      const { rental, owner } = await loadFixture(returnedFixture);
      await expect(rental.connect(owner).openDispute(DEPOSIT + 1n))
          .to.be.revertedWith("Zala virsija uzstata");
      await expect(rental.connect(owner).openDispute(0)).to.be.revertedWith("Zala turi buti > 0");
    });
  });

  // ----------------------------------------------------------------
  describe("Atšaukimas", function () {
    it("nuomininkas atšaukia ir atgauna visą sumą", async function () {
      const { rental, renter } = await loadFixture(reservedFixture);
      await expect(rental.connect(renter).cancelReservation())
          .to.emit(rental, "ReservationCancelled").withArgs(renter.address, TOTAL);
      expect(await rental.state()).to.equal(State.Cancelled);
      await expect(rental.connect(renter).withdraw()).to.changeEtherBalance(renter, TOTAL);
    });

    it("savininkas gali atmesti rezervaciją – pinigai grąžinami nuomininkui", async function () {
      const { rental, owner, renter } = await loadFixture(reservedFixture);
      await rental.connect(owner).cancelReservation();
      expect(await rental.pendingWithdrawals(renter.address)).to.equal(TOTAL);
      expect(await rental.pendingWithdrawals(owner.address)).to.equal(0n);
    });

    it("negalima atšaukti po perdavimo", async function () {
      const { rental, renter } = await loadFixture(activeFixture);
      await expect(rental.connect(renter).cancelReservation()).to.be.revertedWith("Netinkama busena");
    });
  });

  // ----------------------------------------------------------------
  describe("Ginčas", function () {
    it("arbitras skiria dalį užstato savininkui", async function () {
      const { rental, owner, arbiter, renter } = await loadFixture(returnedFixture);
      const claim = ethers.parseEther("0.06");
      const award = ethers.parseEther("0.04");

      await expect(rental.connect(owner).openDispute(claim))
          .to.emit(rental, "DisputeOpened").withArgs(claim);
      expect(await rental.state()).to.equal(State.Disputed);

      await expect(rental.connect(arbiter).resolveDispute(claim + 1n))
          .to.be.revertedWith("Daugiau nei pareikalauta");

      await expect(rental.connect(arbiter).resolveDispute(award))
          .to.emit(rental, "DisputeResolved").withArgs(award, DEPOSIT - award);

      expect(await rental.state()).to.equal(State.Completed);
      expect(await rental.pendingWithdrawals(owner.address)).to.equal(RENT + award);
      expect(await rental.pendingWithdrawals(renter.address)).to.equal(DEPOSIT - award);
    });
  });

  // ----------------------------------------------------------------
  describe("Terminai", function () {
    it("savininkas pasiima užstatą, jei daiktas negrąžintas po termino + GRACE", async function () {
      const { rental, owner, renter } = await loadFixture(activeFixture);

      await expect(rental.connect(owner).claimDeposit()).to.be.revertedWith("Terminas dar nesibaige");

      await time.increase(Number(DAYS) * DAY + DAY + 1);
      await expect(rental.connect(owner).claimDeposit())
          .to.emit(rental, "DepositClaimed").withArgs(RENT + DEPOSIT);

      expect(await rental.pendingWithdrawals(owner.address)).to.equal(TOTAL);
      expect(await rental.pendingWithdrawals(renter.address)).to.equal(0n);
      // nuomininkas nebegali "grąžinti" po to
      await expect(rental.connect(renter).markReturned()).to.be.revertedWith("Netinkama busena");
    });

    it("pavėluotas grąžinimas pažymimas įvykyje", async function () {
      const { rental, renter } = await loadFixture(activeFixture);
      await time.increase(Number(DAYS) * DAY + 10);
      const tx = rental.connect(renter).markReturned();
      await expect(tx).to.emit(rental, "MarkedReturned").withArgs(await time.latest() + 1, true);
    });

    it("nuomininkas užbaigia, jei savininkas nereaguoja CONFIRM_PERIOD", async function () {
      const { rental, owner, renter } = await loadFixture(returnedFixture);

      await expect(rental.connect(renter).finalizeAfterTimeout())
          .to.be.revertedWith("Savininkas dar turi laiko");

      await time.increase(3 * DAY + 1);
      await expect(rental.connect(renter).finalizeAfterTimeout())
          .to.emit(rental, "AutoCompleted").withArgs(RENT, DEPOSIT);

      expect(await rental.pendingWithdrawals(owner.address)).to.equal(RENT);
      expect(await rental.pendingWithdrawals(renter.address)).to.equal(DEPOSIT);
    });
  });

  // ----------------------------------------------------------------
  describe("Lėšų apskaita", function () {
    it("negalima atsiimti du kartus", async function () {
      const { rental, owner } = await loadFixture(returnedFixture);
      await rental.connect(owner).confirmReturn();
      await rental.connect(owner).withdraw();
      await expect(rental.connect(owner).withdraw()).to.be.revertedWith("Nera ka atsiimti");
    });

    it("svetimas negali atsiimti lėšų", async function () {
      const { rental, owner, stranger } = await loadFixture(returnedFixture);
      await rental.connect(owner).confirmReturn();
      await expect(rental.connect(stranger).withdraw()).to.be.revertedWith("Nera ka atsiimti");
    });

    it("negalima užbaigti nuomos du kartus (pakartotinis išmokėjimas)", async function () {
      const { rental, owner } = await loadFixture(returnedFixture);
      await rental.connect(owner).confirmReturn();
      await expect(rental.connect(owner).confirmReturn()).to.be.revertedWith("Netinkama busena");
      expect(await rental.pendingWithdrawals(owner.address)).to.equal(RENT);
    });

    it("sutarties balansas visada lygus neatsiimtoms sumoms", async function () {
      const { rental, owner, arbiter, renter } = await loadFixture(returnedFixture);
      await rental.connect(owner).openDispute(DEPOSIT);
      await rental.connect(arbiter).resolveDispute(DEPOSIT / 4n);
      const pending =
          (await rental.pendingWithdrawals(owner.address)) +
          (await rental.pendingWithdrawals(renter.address));
      expect(await ethers.provider.getBalance(rental.target)).to.equal(pending);
    });
  });

  // ----------------------------------------------------------------
  // v0.3 – DI peržiūros metu pridėti testai
  // ----------------------------------------------------------------
  async function disputedFixture() {
    const f = await returnedFixture();
    await f.rental.connect(f.owner).openDispute(DEPOSIT / 2n);
    return f;
  }

  describe("v0.3: ginčo terminas (arbitras nereaguoja)", function () {
    it("pradedant ginčą įrašomas jo laikas", async function () {
      const { rental } = await loadFixture(disputedFixture);
      expect(await rental.disputedAt()).to.equal(BigInt(await time.latest()));
    });

    it("prieš DISPUTE_PERIOD ginčo užbaigti negalima", async function () {
      const { rental, owner, renter } = await loadFixture(disputedFixture);
      await time.increase(7 * DAY - 10);
      await expect(rental.connect(owner).finalizeDisputeAfterTimeout())
          .to.be.revertedWith("Arbitras dar turi laiko");
      await expect(rental.connect(renter).finalizeDisputeAfterTimeout())
          .to.be.revertedWith("Arbitras dar turi laiko");
      expect(await rental.state()).to.equal(State.Disputed);
    });

    it("po DISPUTE_PERIOD nuomininkas užbaigia: nuoma savininkui, visas užstatas nuomininkui", async function () {
      const { rental, owner, renter } = await loadFixture(disputedFixture);
      await time.increase(7 * DAY + 1);
      await expect(rental.connect(renter).finalizeDisputeAfterTimeout())
          .to.emit(rental, "DisputeTimedOut").withArgs(renter.address, RENT, DEPOSIT);
      expect(await rental.state()).to.equal(State.Completed);
      expect(await rental.pendingWithdrawals(owner.address)).to.equal(RENT);
      expect(await rental.pendingWithdrawals(renter.address)).to.equal(DEPOSIT);

      // lėšos nebėra užrakintos – abu atsiima, sutarties balansas 0
      await rental.connect(owner).withdraw();
      await rental.connect(renter).withdraw();
      expect(await ethers.provider.getBalance(rental.target)).to.equal(0n);
    });

    it("po DISPUTE_PERIOD ginčą gali užbaigti ir savininkas", async function () {
      const { rental, owner } = await loadFixture(disputedFixture);
      await time.increase(7 * DAY + 1);
      await expect(rental.connect(owner).finalizeDisputeAfterTimeout())
          .to.emit(rental, "DisputeTimedOut");
    });

    it("svetimas ir arbitras ginčo per terminą užbaigti negali", async function () {
      const { rental, arbiter, stranger } = await loadFixture(disputedFixture);
      await time.increase(7 * DAY + 1);
      await expect(rental.connect(stranger).finalizeDisputeAfterTimeout())
          .to.be.revertedWith("Tik savininkas arba nuomininkas");
      await expect(rental.connect(arbiter).finalizeDisputeAfterTimeout())
          .to.be.revertedWith("Tik savininkas arba nuomininkas");
    });

    it("pavėlavęs arbitras dar gali spręsti, kol ginčas neužbaigtas; po užbaigimo – nebe", async function () {
      const { rental, owner, arbiter } = await loadFixture(disputedFixture);
      await time.increase(7 * DAY + 1);
      await rental.connect(owner).finalizeDisputeAfterTimeout();
      await expect(rental.connect(arbiter).resolveDispute(0)).to.be.revertedWith("Netinkama busena");
    });

    it("ginčo užbaigti negalima, jei ginčo nėra", async function () {
      const { rental, owner } = await loadFixture(returnedFixture);
      await time.increase(30 * DAY);
      await expect(rental.connect(owner).finalizeDisputeAfterTimeout())
          .to.be.revertedWith("Netinkama busena");
    });
  });

  describe("v0.3: reentrancy ataka per withdraw() (atkuriamas bandymas)", function () {
    it("piktavališka sutartis negali atsiimti lėšų du kartus", async function () {
      const { rental } = await loadFixture(deployFixture);
      const Attacker = await ethers.getContractFactory("ReentrantRenter");
      const attacker = await Attacker.deploy(rental.target);

      await attacker.reserveAndCancel(DAYS, { value: TOTAL });
      expect(await rental.pendingWithdrawals(attacker.target)).to.equal(TOTAL);

      await expect(attacker.attack()).to.changeEtherBalances([attacker, rental], [TOTAL, -TOTAL]);
      expect(await attacker.reentryAttempts()).to.equal(1n);   // bandė įeiti pakartotinai
      expect(await attacker.reentrySucceeded()).to.equal(false); // bet nepavyko
      expect(await rental.pendingWithdrawals(attacker.target)).to.equal(0n);
      expect(await ethers.provider.getBalance(rental.target)).to.equal(0n);
    });
  });
});