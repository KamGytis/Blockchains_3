// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title Daikto nuoma su užstatu
/// @notice Vienas daiktas, vienas nuomos ciklas. Savininkas nuomoja daiktą,
///         nuomininkas sumoka nuomą + užstatą, arbitras sprendžia ginčus dėl žalos.
/// @dev Lėšos išmokamos "pull" principu: sutartis tik įskaito sumas į
///      `pendingWithdrawals`, o dalyvis pats jas atsiima per `withdraw()`.
contract Rental {
    // Būsenos
    enum State {
        Listed,     // 0 – daiktas paskelbtas, laukia nuomininko
        Reserved,   // 1 – nuomininkas sumokėjo, laukiama perdavimo
        Active,     // 2 – daiktas perduotas, nuoma vyksta
        Returned,   // 3 – nuomininkas pažymėjo grąžinimą
        Disputed,   // 4 – savininkas pareiškė žalą, sprendžia arbitras
        Completed,  // 5 – galutinė: lėšos paskirstytos
        Cancelled   // 6 – galutinė: rezervacija atšaukta, viskas grąžinta
    }

    // Konstantos
    uint256 public constant MAX_DAYS = 30;
    /// @notice Kiek laiko po termino savininkas laukia, kol gali pasiimti užstatą.
    uint256 public constant GRACE_PERIOD = 1 days;
    /// @notice Kiek laiko savininkas turi patvirtinti grąžinimą arba pareikšti žalą.
    uint256 public constant CONFIRM_PERIOD = 3 days;
    /// @notice Kiek laiko arbitras turi išspręsti ginčą. Po to bet kuri ginčo šalis
    ///         gali jį užbaigti numatytuoju sprendimu (žala nepripažįstama).
    uint256 public constant DISPUTE_PERIOD = 7 days;

    // Dalyviai ir duomenys
    address public immutable owner;
    address public immutable arbiter;
    address public renter;

    string public itemName;
    uint256 public pricePerDay; // wei
    uint256 public deposit;     // wei

    uint256 public rentalDays;
    uint256 public rentPaid;      // nuomos dalis, laikoma sutartyje
    uint256 public depositHeld;   // užstato dalis, laikoma sutartyje
    uint256 public startTime;
    uint256 public dueTime;
    uint256 public returnedAt;
    uint256 public claimedDamage;
    uint256 public disputedAt;

    State public state;

    mapping(address => uint256) public pendingWithdrawals;

    event TermsUpdated(uint256 pricePerDay, uint256 deposit);
    event Reserved(address indexed renter, uint256 rentalDays, uint256 rent, uint256 deposit);
    event ReservationCancelled(address indexed by, uint256 refund);
    event HandedOver(uint256 startTime, uint256 dueTime);
    event MarkedReturned(uint256 returnedAt, bool late);
    event ReturnConfirmed(uint256 toOwner, uint256 toRenter);
    event DisputeOpened(uint256 claimedDamage);
    event DisputeResolved(uint256 damageToOwner, uint256 depositToRenter);
    event DepositClaimed(uint256 toOwner);
    event AutoCompleted(uint256 toOwner, uint256 toRenter);
    event Withdrawn(address indexed who, uint256 amount);
    event DisputeTimedOut(address indexed by, uint256 toOwner, uint256 toRenter);

    modifier onlyOwner() {
        require(msg.sender == owner, "Tik savininkas");
        _;
    }

    modifier onlyRenter() {
        require(msg.sender == renter, "Tik nuomininkas");
        _;
    }

    modifier onlyArbiter() {
        require(msg.sender == arbiter, "Tik arbitras");
        _;
    }

    modifier inState(State expected) {
        require(state == expected, "Netinkama busena");
        _;
    }

    constructor(
        address _arbiter,
        string memory _itemName,
        uint256 _pricePerDay,
        uint256 _deposit
    ) {
        require(_arbiter != address(0), "Netinkamas arbitras");
        require(_arbiter != msg.sender, "Arbitras negali buti savininkas");
        require(bytes(_itemName).length > 0, "Tuscias pavadinimas");
        require(_pricePerDay > 0, "Kaina turi buti > 0");

        owner = msg.sender;
        arbiter = _arbiter;
        itemName = _itemName;
        pricePerDay = _pricePerDay;
        deposit = _deposit;
        state = State.Listed;
    }

    function updateTerms(uint256 _pricePerDay, uint256 _deposit)
    external
    onlyOwner
    inState(State.Listed)
    {
        require(_pricePerDay > 0, "Kaina turi buti > 0");
        pricePerDay = _pricePerDay;
        deposit = _deposit;
        emit TermsUpdated(_pricePerDay, _deposit);
    }

    /// @notice Kiek reikia sumokėti rezervuojant `_days` dienų.
    function quote(uint256 _days) public view returns (uint256) {
        return pricePerDay * _days + deposit;
    }

    function reserve(uint256 _days) external payable inState(State.Listed) {
        require(msg.sender != owner, "Savininkas negali nuomotis");
        require(msg.sender != arbiter, "Arbitras negali nuomotis");
        require(_days >= 1 && _days <= MAX_DAYS, "Netinkamas dienu skaicius");
        require(msg.value == quote(_days), "Netinkama suma");

        renter = msg.sender;
        rentalDays = _days;
        rentPaid = pricePerDay * _days;
        depositHeld = deposit;
        state = State.Reserved;

        emit Reserved(msg.sender, _days, rentPaid, depositHeld);
    }

    /// @notice Atšaukti gali nuomininkas arba savininkas (atmesti rezervaciją).
    function cancelReservation() external inState(State.Reserved) {
        require(msg.sender == renter || msg.sender == owner, "Tik nuomininkas arba savininkas");

        uint256 refund = rentPaid + depositHeld;
        rentPaid = 0;
        depositHeld = 0;
        state = State.Cancelled;
        pendingWithdrawals[renter] += refund;

        emit ReservationCancelled(msg.sender, refund);
    }

    function confirmHandover() external onlyOwner inState(State.Reserved) {
        startTime = block.timestamp;
        dueTime = block.timestamp + rentalDays * 1 days;
        state = State.Active;
        emit HandedOver(startTime, dueTime);
    }

    function markReturned() external onlyRenter inState(State.Active) {
        returnedAt = block.timestamp;
        state = State.Returned;
        emit MarkedReturned(returnedAt, block.timestamp > dueTime);
    }

    /// @notice Savininkas patvirtina, kad daiktas grąžintas be žalos.
    function confirmReturn() external onlyOwner inState(State.Returned) {
        (uint256 toOwner, uint256 toRenter) = _settle(0);
        emit ReturnConfirmed(toOwner, toRenter);
    }

    function openDispute(uint256 _claimedDamage) external onlyOwner inState(State.Returned) {
        require(_claimedDamage > 0, "Zala turi buti > 0");
        require(_claimedDamage <= depositHeld, "Zala virsija uzstata");
        claimedDamage = _claimedDamage;
        disputedAt = block.timestamp;
        state = State.Disputed;
        emit DisputeOpened(_claimedDamage);
    }

    /// @notice Arbitras nusprendžia, kiek užstato atitenka savininkui (0..claimedDamage).
    function resolveDispute(uint256 _damageToOwner) external onlyArbiter inState(State.Disputed) {
        require(_damageToOwner <= claimedDamage, "Daugiau nei pareikalauta");
        (, uint256 toRenter) = _settle(_damageToOwner);
        emit DisputeResolved(_damageToOwner, toRenter);
    }

    /// @notice Arbitras per DISPUTE_PERIOD neišsprendė ginčo: savininkas arba nuomininkas
    ///         užbaigia ginčą numatytuoju sprendimu – nuoma savininkui, visas užstatas
    ///         nuomininkui (pareikalauta žala nepatvirtinta).
    function finalizeDisputeAfterTimeout() external inState(State.Disputed) {
        require(msg.sender == owner || msg.sender == renter, "Tik savininkas arba nuomininkas");
        require(block.timestamp > disputedAt + DISPUTE_PERIOD, "Arbitras dar turi laiko");
        (uint256 toOwner, uint256 toRenter) = _settle(0);
        emit DisputeTimedOut(msg.sender, toOwner, toRenter);
    }

    /// @notice Nuomininkas negrąžino daikto iki termino + GRACE_PERIOD:
    ///         savininkas pasiima nuomą ir visą užstatą.
    function claimDeposit() external onlyOwner inState(State.Active) {
        require(block.timestamp > dueTime + GRACE_PERIOD, "Terminas dar nesibaige");
        (uint256 toOwner, ) = _settle(depositHeld);
        emit DepositClaimed(toOwner);
    }

    /// @notice Savininkas per CONFIRM_PERIOD nei patvirtino grąžinimo, nei pareiškė žalos:
    ///         nuomininkas užbaigia nuomą ir atgauna užstatą.
    function finalizeAfterTimeout() external onlyRenter inState(State.Returned) {
        require(block.timestamp > returnedAt + CONFIRM_PERIOD, "Savininkas dar turi laiko");
        (uint256 toOwner, uint256 toRenter) = _settle(0);
        emit AutoCompleted(toOwner, toRenter);
    }

    function withdraw() external {
        uint256 amount = pendingWithdrawals[msg.sender];
        require(amount > 0, "Nera ka atsiimti");

        // Checks-Effects-Interactions: pirma nunulinam, tik tada siunčiam
        pendingWithdrawals[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "Pervedimas nepavyko");

        emit Withdrawn(msg.sender, amount);
    }

    function getDetails()
    external
    view
    returns (
        address _owner,
        address _arbiter,
        address _renter,
        string memory _itemName,
        uint256 _pricePerDay,
        uint256 _deposit,
        uint256 _rentalDays,
        uint256 _startTime,
        uint256 _dueTime,
        uint256 _returnedAt,
        uint256 _claimedDamage,
        State _state
    )
    {
        return (
            owner, arbiter, renter, itemName, pricePerDay, deposit,
            rentalDays, startTime, dueTime, returnedAt, claimedDamage, state
        );
    }

    /// @dev Paskirsto lėšas ir uždaro nuomą. `damage` dalis užstato atitenka savininkui.
    function _settle(uint256 damage) private returns (uint256 toOwner, uint256 toRenter) {
        toOwner = rentPaid + damage;
        toRenter = depositHeld - damage; // damage <= depositHeld patikrinta anksčiau

        rentPaid = 0;
        depositHeld = 0;
        state = State.Completed;

        pendingWithdrawals[owner] += toOwner;
        if (toRenter > 0) {
            pendingWithdrawals[renter] += toRenter;
        }
    }
}