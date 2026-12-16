# Daikto nuoma su užstatu – išmanioji sutartis ir DApp

Darbas atliktas individualiai.
Pasirinktas savarankiškas verslo modelis: daikto nuoma su užstatu ir arbitru.

## 1. Sprendžiama problema

Žmonės nuomoja vieni kitiems daiktus (dviratį, fotoaparatą, įrankius). Abi pusės rizikuoja:

- **savininkas**, kad daiktas negrįš arba bus sugadintas;
- **nuomininkas**, kad sumokės, o daikto negaus, arba kad savininkas be pagrindo pasiliks užstatą.

Sutartis veikia kaip neutralus tarpininkas: ji laiko nuomos mokestį ir užstatą, kol abi pusės atliks savo veiksmus. Pinigus paskirsto pagal iš anksto žinomas taisykles, o ginčą dėl žalos sprendžia trečioji šalis.

## 2. Dalyviai ir jų teisės

| Dalyvis | Kas tai | Ką gali daryti |
|---|---|---|
| **Savininkas** (`owner`) | Diegia sutartį | Keisti kainą ir užstatą (tik būsenoje `Listed`), atmesti rezervaciją, patvirtinti perdavimą, patvirtinti grąžinimą, pradėti ginčą, pasiimti užstatą, jei daiktas negrąžintas laiku |
| **Nuomininkas** (`renter`) | Bet kas, išskyrus savininką ir arbitrą; nustatomas rezervuojant | Rezervuoti ir sumokėti, atšaukti rezervaciją, pažymėti grąžinimą, užbaigti nuomą, jei savininkas nereaguoja |
| **Arbitras** (`arbiter`) | Nurodomas diegiant, negali būti savininkas | Tik išspręsti ginčą: nuspręsti, kiek užstato atitenka savininkui |
| **Bet kas** | – | Skaityti duomenis, atsiimti **savo** neatsiimtas lėšas (`withdraw`) |

## 3. Būsenos

```mermaid
flowchart TD
    L["<b>Listed</b><br/>daiktas paskelbtas"]
    R["<b>Reserved</b><br/>sumokėta nuoma + užstatas"]
    A["<b>Active</b><br/>daiktas pas nuomininką"]
    T["<b>Returned</b><br/>laukia savininko patikros"]
    D["<b>Disputed</b><br/>sprendžia arbitras"]
    C["<b>Completed</b><br/>lėšos paskirstytos"]
    X["<b>Cancelled</b><br/>pinigai grąžinti nuomininkui"]

    L -->|"reserve()"| R
    R -->|"confirmHandover()"| A
    A -->|"markReturned()"| T
    T -->|"confirmReturn()<br/>finalizeAfterTimeout() ⏱"| C

    R -->|"cancelReservation()"| X
    T -->|"openDispute()"| D
    D -->|"resolveDispute()"| C
    A -.->|"claimDeposit() ⏱"| C

    classDef normal fill:#eef2ff,stroke:#6366f1,color:#111
    classDef final fill:#dcfce7,stroke:#16a34a,color:#111
    classDef cancel fill:#fee2e2,stroke:#dc2626,color:#111
    classDef dispute fill:#fef9c3,stroke:#ca8a04,color:#111
    class L,R,A,T normal
    class C final
    class X cancel
    class D dispute
```

Punktyrinė rodyklė su ⏱ – veiksmas galimas tik praėjus terminui. Žalia – sėkminga pabaiga, raudona – atšaukta, geltona – ginčas.
## 4. Pagrindiniai veiksmai

| # | Veiksmas | Funkcija | Kas | Būsena prieš → po | Lėšos |
|---|---|---|---|---|---|
| 1 | Daikto paskelbimas | `constructor(arbiter, itemName, pricePerDay, deposit)` | savininkas | → `Listed` | – |
| 1a | Sąlygų keitimas | `updateTerms(price, deposit)` | savininkas | `Listed` | – |
| 2 | Rezervacija | `reserve(days)` + `msg.value` | nuomininkas | `Listed → Reserved` | Įneša `pricePerDay × days + deposit` |
| 3 | Atšaukimas / atmetimas | `cancelReservation()` | nuomininkas arba savininkas | `Reserved → Cancelled` | Visa suma įskaitoma nuomininkui |
| 4 | Perdavimas | `confirmHandover()` | savininkas | `Reserved → Active` | Prasideda terminas `dueTime = now + days` |
| 5 | Grąžinimas | `markReturned()` | nuomininkas | `Active → Returned` | Įvykyje pažymima, ar pavėluota |
| 6 | Grąžinimo patvirtinimas | `confirmReturn()` | savininkas | `Returned → Completed` | Nuoma → savininkui, užstatas → nuomininkui |
| 7 | Ginčo pradžia | `openDispute(claimedDamage)` | savininkas | `Returned → Disputed` | `0 < žala ≤ užstatas` |
| 8 | Ginčo sprendimas | `resolveDispute(damageToOwner)` | arbitras | `Disputed → Completed` | Nuoma + `damageToOwner` → savininkui, likęs užstatas → nuomininkui |
| 9 | Negrąžintas daiktas | `claimDeposit()` | savininkas | `Active → Completed` | Po `dueTime + 1 d.`: nuoma + visas užstatas → savininkui |
| 10 | Savininkas nereaguoja | `finalizeAfterTimeout()` | nuomininkas | `Returned → Completed` | Po `returnedAt + 3 d.`: kaip 6 žingsnyje |
| 11 | Lėšų atsiėmimas | `withdraw()` | bet kas, turintis įskaitytų lėšų | – | Išmoka `pendingWithdrawals[msg.sender]` |

**Priimama suma:** lygiai `pricePerDay × days + deposit` wei (`quote(days)`). Kitokia suma atmetama. Nuomos trukmė: 1–30 dienų.

## 5. Sekų diagrama

### 5.1 Sėkminga eiga

```mermaid
sequenceDiagram
    actor S as Savininkas
    actor N as Nuomininkas
    participant C as Rental sutartis

    S->>C: deploy(arbitras, "Kalnų dviratis", 0.01 ETH/d., užstatas 0.1 ETH)
    Note over C: Listed
    N->>C: reserve(3) + 0.13 ETH
    Note over C: Reserved – laiko 0.03 nuomos + 0.1 užstato
    S->>C: confirmHandover()
    Note over C: Active – dueTime = dabar + 3 d.
    Note over S,N: Fizinis daikto perdavimas (už grandinės ribų)
    N->>C: markReturned()
    Note over C: Returned
    S->>C: confirmReturn()
    Note over C: Completed – savininkui 0.03, nuomininkui 0.1
    S->>C: withdraw()
    C-->>S: 0.03 ETH
    N->>C: withdraw()
    C-->>N: 0.1 ETH
```

1. Savininkas įdiegia sutartį su daikto pavadinimu, dienos kaina, užstatu ir arbitro adresu.
2. Nuomininkas pasirenka dienų skaičių ir sumoka nuomą + užstatą. Pinigai lieka sutartyje.
3. Savininkas fiziškai perduoda daiktą ir tai patvirtina. Nuo šios akimirkos skaičiuojamas terminas.
4. Nuomininkas grąžina daiktą ir tai pažymi sutartyje.
5. Savininkas patikrina daiktą ir patvirtina, kad žalos nėra. Sutartis įskaito nuomą savininkui, užstatą nuomininkui.
6. Kiekvienas pats atsiima savo dalį (`withdraw`).

### 5.2 Alternatyvūs scenarijai

```mermaid
sequenceDiagram
    actor S as Savininkas
    actor N as Nuomininkas
    actor A as Arbitras
    participant C as Rental sutartis

    rect rgb(240,240,255)
    Note over S,C: A) Atšaukimas prieš perdavimą
    N->>C: reserve(3) + 0.13 ETH
    N->>C: cancelReservation()
    Note over C: Cancelled – nuomininkui įskaityta 0.13
    end

    rect rgb(255,240,240)
    Note over S,C: B) Ginčas dėl žalos
    N->>C: markReturned()
    S->>C: openDispute(0.06 ETH)
    Note over C: Disputed
    A->>C: resolveDispute(0.04 ETH)
    Note over C: Completed – savininkui 0.03+0.04, nuomininkui 0.06
    end

    rect rgb(240,255,240)
    Note over S,C: C) Daiktas negrąžintas
    Note over N: termino + 1 d. praėjo
    S->>C: claimDeposit()
    Note over C: Completed – savininkui 0.13
    end
```

- **A)** Kol savininkas nepatvirtino perdavimo, nuomininkas gali persigalvoti, o savininkas gali atmesti rezervaciją. Abiem atvejais visa suma grąžinama nuomininkui.
- **B)** Jei savininkas mano, kad daiktas sugadintas, jis nurodo žalos sumą (ne didesnę už užstatą). Arbitras nusprendžia, kiek iš tos sumos savininkas gaus (nuo 0 iki pareikalautos sumos). Likusi užstato dalis grįžta nuomininkui.
- **C)** Jei nuomininkas negrąžina daikto iki termino + 1 dienos, savininkas pasiima nuomą ir visą užstatą.

## 6. Ką užtikrina sutartis

- **Teisės:** kiekvienas veiksmas tikrina `msg.sender` (modifikatoriai `onlyOwner`, `onlyRenter`, `onlyArbiter`).
- **Veiksmų tvarka:** kiekviena funkcija leidžiama tik tam tikroje būsenoje (`inState`). Pvz., negalima atšaukti po perdavimo ar užbaigti nuomos du kartus.
- **Duomenų tikrinimas:** tiksli mokėjimo suma, 1–30 dienų, žala ≤ užstatas, arbitro sprendimas ≤ pareikalautai žalai.
- **Atmestas veiksmas nieko nekeičia:** `require` nepavykus, visa transakcija atšaukiama (`revert`).
- **Lėšų apskaita:** sutarties balansas visada lygus įskaitytoms, bet dar neatsiimtoms sumoms ir dar laikomoms sumoms. Išmokama **pull** principu: `withdraw()` pirma nunulina balansą, tik tada siunčia ETH (Checks-Effects-Interactions). Taip negalima atsiimti du kartus ar pasinaudoti reentrancy.
- **Įvykiai:** kiekvienas būsenos pokytis skelbia įvykį (`Reserved`, `HandedOver`, `MarkedReturned`, `DisputeOpened`, …), kurį gali sekti DApp.
- Sumos saugomos ir skaičiuojamos **wei** (sveikieji skaičiai).

## 7. Prielaidos ir apribojimai

- **Sutartis nemato fizinio pasaulio.** Ji negali patikrinti, ar daiktas tikrai perduotas, grąžintas ar sugadintas, todėl remiasi dalyvių patvirtinimais. Dalyviai gali meluoti, pvz., nuomininkas gali pažymėti grąžinimą negrąžinęs daikto. Tada savininkas pradeda ginčą, bet gali gauti daugiausia užstato dydžio kompensaciją, todėl užstatas turėtų atitikti daikto vertę.
- **Arbitru reikia pasitikėti.** Jis sprendžia vienas ir jo sprendimas galutinis. Jis negali paimti lėšų sau ir negali skirti savininkui daugiau, nei šis pareikalavo.
- **Kas nutinka, jei dalyvis neatlieka veiksmo:**

| Kas nereaguoja | Būsena | Pasekmė |
|---|---|---|
| Savininkas neperduoda daikto | `Reserved` | Nuomininkas bet kada atšaukia ir atgauna visą sumą |
| Nuomininkas negrąžina daikto | `Active` | Po `dueTime + 1 d.` savininkas pasiima nuomą + užstatą (`claimDeposit`) |
| Savininkas nepatvirtina grąžinimo | `Returned` | Po 3 d. nuomininkas užbaigia nuomą ir atgauna užstatą (`finalizeAfterTimeout`) |
| Arbitras nesprendžia ginčo | `Disputed` | **Lėšos lieka užrakintos.** Žinomas apribojimas; galima tobulinti (pvz., ginčo terminas su numatytuoju sprendimu) |
| Kas nors neatsiima lėšų | `Completed` / `Cancelled` | Lėšos lieka įskaitytos ir gali būti atsiimtos bet kada |

- **Laikas:** terminai remiasi `block.timestamp`. Blokų gamintojas gali jį paslinkti keliomis sekundėmis, bet terminams, matuojamiems dienomis, tai nesvarbu.
- **Vienas daiktas, vienas nuomos ciklas.** Norint vėl nuomoti, diegiama nauja sutartis.

## 8. Kuo modelis skiriasi nuo bazinio prekybos scenarijaus

| Bazinis (prekyba) | Šis modelis (nuoma) |
|---|---|
| Vienas mokėjimas, kuris atitenka pardavėjui | Dvi lėšų dalys: nuoma (savininkui) ir užstatas (paprastai grįžta nuomininkui) |
| Daiktas keliauja viena kryptimi | Daiktas perduodamas ir **grąžinamas**, todėl yra du fiziniai etapai |
| Nėra terminų | Trys su laiku susijusios taisyklės: nuomos terminas, `GRACE_PERIOD`, `CONFIRM_PERIOD` |
| Nėra ginčų | **Arbitras** ir dalinis užstato padalijimas |
| Neveikiančio dalyvio problema neišspręsta | Kiekvienam etapui numatyta, kaip judėti toliau, jei kita šalis nereaguoja |

## 9. Projekto struktūra

```
contracts/Rental.sol      – išmanioji sutartis
test/Rental.test.js       – automatiniai testai (Hardhat + Chai)
scripts/deploy.js         – diegimas, adreso ir ABI įrašymas į frontend/src/contract.json
hardhat.config.js
```

## 10. Paleidimas (v0.1)

Reikalavimai: Node.js 20+ (testuota su 22), npm.

```bash
npm install                 # priklausomybės
npx hardhat compile         # kompiliavimas (Solidity 0.8.28)
npx hardhat test            # testai
```

Diegimas į vietinį tinklą:

```bash
# 1 terminalas – vietinis tinklas (RPC http://127.0.0.1:8545, chainId 31337)
npx hardhat node

# 2 terminalas – sutarties diegimas
npx hardhat run scripts/deploy.js --network localhost
```

Diegimo skriptas naudoja Hardhat testines paskyras:

| Paskyra | Vaidmuo |
|---|---|
| #0 `0xf39F…2266` | Savininkas (diegia) |
| #1 `0x7099…79C8` | Arbitras |
| #2 `0x3C44…93BC` | Nuomininkas |

Pradiniai duomenys: „Kalnų dviratis“, 0.01 ETH/d., užstatas 0.1 ETH.

## 11. Testų rezultatai (v0.1)

```
26 passing
```

Testuojama: diegimas; visa sėkminga eiga su balansų patikra; teisės (svetimi adresai, savininkas ir arbitras negali nuomotis); netinkama suma ir dienų skaičius; veiksmai ne ta tvarka; atšaukimas (nuomininko ir savininko); ginčas su daliniu užstatu; visi trys terminų scenarijai (`time.increase`); dvigubas atsiėmimas ir dvigubas užbaigimas; sutarties balanso ir apskaitos atitikimas.


## 12. Šaltiniai ir DI naudojimas

- Solidity, Hardhat, ethers.js dokumentacija.
- Modelio idėja: užduoties sąlygos „Savarankiškai pasirinktas modelis“ (nuoma su užstatu).
- DI pagalba: Naudota Claude Oppus 5.5 pagalbai rašant README.md, diagramų klaidų patikrinimui.  
