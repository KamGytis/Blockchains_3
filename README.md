# Daikto nuoma su užstatu – išmanioji sutartis ir DApp

## 1. Sprendžiama problema

Žmonės nuomoja vieni kitiems daiktus (dviratį, fotoaparatą, įrankius). Abi pusės rizikuoja:

- **savininkas**, kad daiktas negrįš arba bus sugadintas;
- **nuomininkas**, kad sumokės, o daikto negaus, arba kad savininkas be pagrindo pasiliks užstatą.

Sutartis veikia kaip neutralus tarpininkas (escrow): ji laiko nuomos mokestį ir užstatą, kol abi pusės atliks savo veiksmus. Pinigus paskirsto pagal iš anksto žinomas taisykles, o ginčą dėl žalos sprendžia trečioji šalis, arbitras.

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
  D -.->|"finalizeDisputeAfterTimeout() ⏱"| C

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

Galutinės būsenos: **`Completed`** (lėšos paskirstytos) ir **`Cancelled`** (rezervacija atšaukta, viskas grąžinta nuomininkui).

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
| 8a | Arbitras nereaguoja *(v0.3)* | `finalizeDisputeAfterTimeout()` | savininkas arba nuomininkas | `Disputed → Completed` | Po `disputedAt + 7 d.`: nuoma → savininkui, visas užstatas → nuomininkui (žala nepatvirtinta) |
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
| Arbitras nesprendžia ginčo | `Disputed` | Po 7 d. savininkas arba nuomininkas užbaigia ginčą (`finalizeDisputeAfterTimeout`): nuoma savininkui, visas užstatas nuomininkui. *(v0.2 versijoje lėšos likdavo užrakintos – ištaisyta v0.3, žr. [docs/ai-review.md](docs/ai-review.md))* |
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


## 9. Decentralizuota aplikacija (DApp)

Interneto sąsaja (`frontend/`) leidžia kiekvienam dalyviui per MetaMask matyti nuomos būseną ir atlikti tik jam leidžiamus veiksmus.

- **Prisijungimas per MetaMask** – rodoma aktyvi paskyra, tinklas ir vaidmuo (Savininkas / Nuomininkas / Arbitras / Svetimas). Jei pasirinktas ne Hardhat tinklas, rodomas įspėjimas ir sutartis neskaitoma.
- **Proceso juosta** – Paskelbta → Rezervuota → Perduota → Grąžinta → Baigta (ginčas ir atšaukimas pažymimi atskirai).
- **„Kitas žingsnis“** – pagal vaidmenį ir būseną paaiškina, ką daryti dabar, su konkrečiomis terminų datomis.
- **Veiksmai** – rodomi tik prisijungusio vaidmens veiksmai; mygtukas aktyvus tik tada, kai veiksmas leidžiamas dabartinėje būsenoje.
  Varnelė „Rodyti visų vaidmenų veiksmus“ (testavimui) įjungia visus mygtukus – taip galima parodyti, kad **sutartis pati atmeta** neleistinus veiksmus. Mygtukų slėpimas yra tik patogumas, teisės tikrinamos sutartyje (`require`).
- **Formos** – rezervuojant iš karto parodoma mokėtina suma; dienų skaičius, žalos ir arbitro sumos tikrinamos rašant.
- **Transakcijos eiga** – „patvirtinkite MetaMask'e…“ → „laukiama patvirtinimo bloke…“ (su tx hash) → „patvirtinta“ (bloko numeris ir `gasUsed`); po to duomenys atnaujinami.
- **Klaidos** – atskiriama, ar transakcija atmesta piniginėje, ar ją atmetė sutartis (rodoma `require` priežastis, pvz. „Tik savininkas“).
- **Paskyros keitimas** – pakeitus paskyrą MetaMask'e, vaidmuo, duomenys ir veiksmai atsinaujina automatiškai; pakeitus tinklą – puslapis perkraunamas.
- **Automatinis atnaujinimas** *(v0.3)* – kai tinkle atsiranda naujas blokas (pvz. veiksmą atliko kitas dalyvis kitame lange), duomenys atsinaujina be paspaudimo.
- **Skaitymas tiesiai iš Hardhat** *(v0.3)* – vietiniame tinkle duomenys skaitomi per `JsonRpcProvider` (`http://127.0.0.1:8545`), o MetaMask naudojamas tik transakcijoms pasirašyti. Taip išvengiama MetaMask talpyklos problemos perkrovus `hardhat node`.
- **Prisitaikymas** prie mažų ekranų ir tamsi tema (pagal sistemos nustatymą).

### GUI veiksmai ir sutarties funkcijos

| Mygtukas / laukas | Kas mato | Kada aktyvus | Sutarties funkcija |
|---|---|---|---|
| Prisijungti per MetaMask | visi | – | (skaito `getDetails()`, `pendingWithdrawals()`) |
| Dienų skaičius + **Rezervuoti** | Svetimas | `Listed` | `quote(days)` → `reserve(days)` + `value` |
| **Atšaukti rezervaciją** | Nuomininkas, Savininkas | `Reserved` | `cancelReservation()` |
| **Patvirtinti perdavimą** | Savininkas | `Reserved` | `confirmHandover()` |
| **Grąžinau daiktą** | Nuomininkas | `Active` | `markReturned()` |
| **Pasiimti užstatą (negrąžinta)**  | Savininkas | `Active`, po `dueTime + 1 d.` | `claimDeposit()` |
| **Patvirtinti grąžinimą (be žalos)** | Savininkas | `Returned` | `confirmReturn()` |
| Žala, ETH + **Pareikšti žalą** | Savininkas | `Returned` | `openDispute(wei)` |
| **Užbaigti (savininkas nereaguoja)**  | Nuomininkas | `Returned`, po `returnedAt + 3 d.` | `finalizeAfterTimeout()` |
| Savininkui skirti, ETH + **Išspręsti ginčą** | Arbitras | `Disputed` | `resolveDispute(wei)` |
| **Atsiimti lėšas** | kas turi neatsiimtų lėšų | `pendingWithdrawals > 0` | `withdraw()` |
| **Užbaigti ginčą (arbitras nereaguoja)** ⏱ | Savininkas, Nuomininkas | `Disputed`, po `disputedAt + 7 d.` | `finalizeDisputeAfterTimeout()` |

## 10. Projekto struktūra

```
contracts/Rental.sol        – išmanioji sutartis
contracts/test/ReentrantRenter.sol – piktavališka sutartis tik reentrancy testui (v0.3)
test/Rental.test.js         – automatiniai sutarties testai (Hardhat + Chai)
scripts/deploy.js           – diegimas; įrašo adresą ir ABI į frontend/src/contract.json
scripts/v03/                – v0.3 bandymai: užrakintų lėšų demonstracija, gas palyginimas
frontend/
  index.html                – sąsajos struktūra
  src/main.js               – DApp logika (ethers.js + MetaMask)
  src/style.css             – stiliai
  src/contract.json         – sugeneruojamas diegiant (į Git nekeliamas)
docs/
  EKRANVAIZDZIAI.md         – rankinio patikrinimo ekrano nuotraukos ir aprašas
  ai-review.md              – v0.3 DI peržiūra, sprendimai ir v0.2 / v0.3 palyginimas
  img/                      – ekrano nuotraukos
hardhat.config.js
```

## 11. Paleidimas

### Naudotos versijos

| Įrankis | Versija |
|---|---|
| Node.js | 24.11 (tinka 20+) |
| Hardhat | 2.30 (`@nomicfoundation/hardhat-toolbox` 5) |
| Solidity | 0.8.28 |
| ethers.js | 6.17 |
| Vite | žr. `frontend/package.json` |
| MetaMask | naršyklės plėtinys |

> ⚠ Nenaudokite `npm audit fix --force` – jis atnaujina Hardhat į 3 versiją, kuri nesuderinama su šiuo projektu.

### Tinklo parametrai

| Parametras | Reikšmė |
|---|---|
| RPC adresas | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Valiuta | `ETH` |

### 1. Priklausomybės (vieną kartą)

```bash
npm install                 # sutarčiai ir testams (projekto šakniniame aplanke)
cd frontend && npm install  # sąsajai
cd ..
```

### 2. Paleidimas – trys terminalai

```bash
# 1 terminalas – vietinis Ethereum tinklas (palikti veikti)
npx hardhat node

# 2 terminalas – sutarties diegimas (projekto šakniniame aplanke)
npx hardhat run scripts/deploy.js --network localhost

# 3 terminalas – sąsaja
cd frontend
npm run dev                 # atidaryti http://localhost:5173
```

**Kaip sąsaja gauna sutarties adresą ir ABI:** `scripts/deploy.js` po diegimo įrašo `{ address, chainId, abi }` į `frontend/src/contract.json`, o `frontend/src/main.js` jį importuoja (`import contractInfo from "./contract.json"`). Vite pastebi failo pasikeitimą ir perkrauna puslapį.

### 3. Paskyros ir pradiniai duomenys

Diegimo skriptas naudoja Hardhat testines paskyras (jų privatūs raktai rodomi `npx hardhat node` išvestyje; jie vieši ir skirti tik vietiniam tinklui):

| Hardhat paskyra | Adresas | Vaidmuo |
|---|---|---|
| #0 | `0xf39F…2266` | Savininkas (diegia sutartį) |
| #1 | `0x7099…79C8` | Arbitras |
| #2 | `0x3C44…93BC` | Nuomininkas (rezervuoja per DApp) |

Pradiniai duomenys: „Kalnu dviratis“, 0.01 ETH už dieną, užstatas 0.1 ETH.

### 4. MetaMask nustatymai

1. **Pridėti tinklą:** Networks → Add a custom network → pavadinimas `Hardhat Local`, RPC `http://127.0.0.1:8545`, Chain ID `31337`, valiuta `ETH`.
2. **Importuoti paskyras** #0, #1, #2 (Add account → Import account → privatus raktas iš `hardhat node` išvesties) ir patogumui pervadinti į Savininkas / Arbitras / Nuomininkas.
3. **Prijungti visas paskyras prie svetainės:** ☰ → All Permissions → `localhost:5173` → pažymėti visas paskyras. Kitaip pakeitus paskyrą MetaMask'e puslapis jos nematys.
4. Svetainei `localhost:5173` pasirinkti tinklą **Hardhat Local**.

### 5. Demonstracija iš pradinės būsenos

Naujam nuomos ciklui pakanka iš naujo paleisti diegimą (2 terminale) ir perkrauti puslapį – būsena vėl bus `Listed`.

### Žinomos problemos ir sprendimai

| Problema | Priežastis | Sprendimas |
|---|---|---|
| `could not decode result data` | Tuo adresu nėra sutarties (perkrautas `hardhat node`, bet neįdiegta iš naujo) arba MetaMask'e pasirinktas ne Hardhat tinklas | Paleisti deploy; MetaMask'e pasirinkti Hardhat Local |
| `Transaction failed` / `could not coalesce error` po `hardhat node` perkrovimo | MetaMask prisimena seną paskyros nonce | Kiekvienai paskyrai: Settings → Developer tools → **Delete activity and nonce data** |
| *(tik v0.2)* Po sėkmingos transakcijos rodomi seni duomenys (kita būsena, kitas nuomininkas) | MetaMask talpina skaitymo rezultatus pagal bloko numerį; perkrovus tinklą numeriai kartojasi | v0.3 sąsaja skaito duomenis tiesiai iš Hardhat node. v0.2 versijoje: po deploy `npx hardhat console --network localhost` → `await network.provider.send("hardhat_mine", ["0x3e8"])` |

## 12. Testavimas

### Automatiniai sutarties testai

```bash
npx hardhat test
```

Rezultatas: **34 passing** (v0.2 – 26; v0.3 pridėti 8 testai, žr. [docs/ai-review.md](docs/ai-review.md)).

| Grupė | Kas tikrinama |
|---|---|
| Diegimas | Pradiniai duomenys; savininkas negali būti arbitru |
| Sėkminga eiga | Rezervacija → perdavimas → grąžinimas → patvirtinimas → abiejų atsiėmimas; tikrinami balansai ir įvykiai; sutarties balansas po visko lygus 0 |
| Teisės | Svetimi adresai negali patvirtinti perdavimo, grąžinimo, pradėti ar spręsti ginčo; savininkas ir arbitras negali nuomotis; svetimas negali atšaukti |
| Netinkami duomenys ir tvarka | Netinkama suma ir dienų skaičius; dviguba rezervacija; grąžinimas prieš perdavimą; patvirtinimas prieš grąžinimą; sąlygų keitimas po rezervacijos; žala > užstatas arba 0 |
| Atšaukimas | Nuomininkas ir savininkas gali atšaukti (grąžinama visa suma); po perdavimo – negalima |
| Ginčas | Arbitras skiria dalį užstato; negali skirti daugiau nei pareikalauta |
| Terminai (`time.increase`) | Savininkas pasiima užstatą po termino + 1 d.; pavėluotas grąžinimas pažymimas įvykyje; nuomininkas užbaigia, jei savininkas nereaguoja 3 d. |
| Lėšų apskaita | Negalima atsiimti du kartus; svetimas negali atsiimti; negalima užbaigti nuomos du kartus; sutarties balansas = neatsiimtų lėšų suma |
| Ginčo terminas *(v0.3)* | Prieš 7 d. užbaigti negalima; po termino užbaigia savininkas arba nuomininkas; svetimas ir arbitras – ne; pavėlavęs arbitras dar gali spręsti, kol neužbaigta; lėšos nebeužstringa |
| Reentrancy *(v0.3)* | Piktavališka sutartis (`ReentrantRenter`) bando pakartotinai iškviesti `withdraw()` – nepavyksta, išmokama tik vieną kartą |

Kiekvienas atmetimo testas taip pat patikrina, kad atmestas veiksmas nepakeitė būsenos ar apskaitos.

### Rankinis DApp patikrinimas su MetaMask

Visi scenarijai patikrinti rankiniu būdu su trimis MetaMask paskyromis. Ekrano nuotraukos ir aprašas – **[docs/EKRANVAIZDZIAI.md](docs/EKRANVAIZDZIAI.md)**.

| Scenarijus | Rezultatas |
|---|---|
| Sėkminga eiga (rezervacija → perdavimas → grąžinimas → patvirtinimas → atsiėmimas) | ✅ |
| Ginčas: žala 0.05 ETH, arbitras skiria 0.03 ETH; savininkas gauna 0.09, nuomininkas 0.07 ETH | ✅ |
| Rezervacijos atšaukimas, visa suma grąžinta | ✅ |
| Neleistinas veiksmas (nuomininkas spaudžia „Patvirtinti perdavimą“) – sutartis atmeta „Tik savininkas“ | ✅ |
| Transakcijos atmetimas MetaMask lange – rodoma „atšaukta piniginėje“ | ✅ |
| Netinkama įvestis (arbitras įveda daugiau nei pareikalauta) – klaida rodoma iš karto | ✅ |
| Paskyros keitimas MetaMask'e – vaidmuo ir veiksmai atsinaujina | ✅ |
| Telefono ekranas | ✅ |

![Sėkminga eiga – perduota](docs/img/06-perduota-savininkas.png)

![Ginčas – arbitro vaizdas](docs/img/18-gincas-arbitras.png)

### Faktinės gas sąnaudos (vietinis tinklas)

| Veiksmas | Funkcija | gasUsed |
|---|---|---|
| Rezervacija | `reserve()` | 140 342 |
| Perdavimo patvirtinimas | `confirmHandover()` | 75 172 |
| Grąžinimas | `markReturned()` | 54 663 |
| Grąžinimo patvirtinimas | `confirmReturn()` | 76 059 |
| Žalos pareiškimas | `openDispute()` | 74 675 *(v0.2: 52 495 – v0.3 papildomai įrašomas `disputedAt`)* |
| Ginčo sprendimas | `resolveDispute()` | 78 583 |
| Rezervacijos atšaukimas | `cancelReservation()` | 53 486 |
| Lėšų atsiėmimas | `withdraw()` | 30 433 |
| Ginčo užbaigimas po termino *(v0.3)* | `finalizeDisputeAfterTimeout()` | 78 903 |


## 13. Šaltiniai ir DI naudojimas

- [Solidity dokumentacija](https://docs.soliditylang.org/), [Hardhat](https://hardhat.org/docs), [ethers.js v6](https://docs.ethers.org/v6/), [MetaMask](https://docs.metamask.io/), [Vite](https://vite.dev/).
- Sąsajos spalvų paletė ir elementų stilius perimti iš ankstesnio savo projekto (`zaidimas.css`).
- DI naudojimas: Naudota Claude Oppus 5.5 pagalbai rašant README.md, EKRANVAIZDZIAI.md, diagramų klaidų patikrinimui ir v0.3 peržiūra ([docs/ai-review.md](docs/ai-review.md)).
