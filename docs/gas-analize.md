# Transakcijų ir gas sąnaudų analizė

## 1. Metodika

| | |
|---|---|
| **Tinklas** | Vietinis Hardhat tinklas (`npx hardhat node`), RPC `http://127.0.0.1:8545`, chain ID 31337 |
| **Kodo versija** | `v0.3` (`contracts/Rental.sol`, Solidity 0.8.28, optimizatorius išjungtas – Hardhat numatytieji nustatymai) |
| **Scenarijus** | **A:** diegimas → `reserve(3)` (0.01 ETH/d., užstatas 0.1 ETH, iš viso 0.13 ETH) → `confirmHandover` → `markReturned` → `openDispute(0.05 ETH)` → `resolveDispute(0.03 ETH)` → savininko ir nuomininko `withdraw`. **B:** atskira sutarties kopija → `reserve(3)` → `cancelReservation` |
| **Duomenų šaltinis** | Patvirtintų transakcijų kvitai (`tx.wait()` → `receipt.gasUsed`, `receipt.gasPrice` = *effectiveGasPrice*) |
| **Skriptas** | `scripts/gas-analysis.js` – įdiegia **atskirą** sutarties kopiją (DApp naudojamos nekeičia) ir sugeneruoja [`docs/gas-rezultatai.md`](gas-rezultatai.md) |

**Kaip atkartoti:**

```bash
npx hardhat node                                              # 1 terminalas
npx hardhat run scripts/gas-analysis.js --network localhost   # 2 terminalas
```

`gasUsed` reikšmės yra deterministinės – tas pats kodas ir scenarijus visada duoda tuos pačius skaičius. `effectiveGasPrice` (taigi ir mokestis ETH) priklauso nuo tinklo būsenos ir kiekvieną kartą gali skirtis.

> **Kodėl ne `gasLimit`.** `gasLimit` – tai viršutinė riba, kiek transakcija *gali* sunaudoti. Hardhat skripte ji nustatyta automatiškai 16 777 216 visoms transakcijoms, MetaMask ją apskaičiuoja iš `estimateGas` su atsarga. Faktiškai sumokama tik už **`gasUsed`** – nepanaudota dalis nemokama. Todėl lentelėje `gasLimit` parodytas tik palyginimui.

## 2. Rezultatai

Tikslūs skaičiai (įskaitant tx hash, effectiveGasPrice ir mokestį kiekvienai transakcijai) – [`docs/gas-rezultatai.md`](gas-rezultatai.md).

| Veiksmas | Funkcija | Kokius duomenis keičia | **gasUsed** |
|---|---|---|---|
| Sutarties diegimas | `constructor(...)` | Įrašomas sutarties kodas (~bytecode); `itemName`, `pricePerDay`, `deposit`, `state` | **2 776 015** |
| Rezervacija | `reserve(3)` + 0.13 ETH | `renter`, `rentalDays`, `rentPaid`, `depositHeld`: 0 → reikšmė (**4 naujos** saugyklos vietos); `state`: 0 → 1 (taip pat nauja reikšmė); sutartis gauna ETH; įvykis `Reserved` | **140 320** |
| Perdavimo patvirtinimas | `confirmHandover()` | `startTime`, `dueTime`: 0 → reikšmė (**2 naujos**); `state` | **75 105** |
| Grąžinimas | `markReturned()` | `returnedAt`: 0 → reikšmė (**1 nauja**); `state` | **54 663** |
| Žalos pareiškimas | `openDispute(0.05 ETH)` | `claimedDamage`, `disputedAt`: 0 → reikšmė (**2 naujos**); `state` | **74 675** |
| Ginčo sprendimas | `resolveDispute(0.03 ETH)` | `pendingWithdrawals[owner]`, `[renter]`: 0 → reikšmė (**2 naujos**); `rentPaid`, `depositHeld`: reikšmė → 0 (**2 išvalomos**); `state` | **78 583** |
| Rezervacijos atšaukimas | `cancelReservation()` | `pendingWithdrawals[renter]`: 0 → reikšmė (**1 nauja**); `rentPaid`, `depositHeld` → 0 (**2 išvalomos**); `state` | **53 486** |
| Lėšų atsiėmimas | `withdraw()` | `pendingWithdrawals[msg.sender]` → 0 (**1 išvaloma**); ETH pervedimas | **30 433** |

## 3. Rezultatų palyginimas ir priežastys

Kiekviena transakcija moka **21 000 gas** bazinę kainą ir po kelis gas už kiekvieną `calldata` baitą. Toliau didžiąją dalį skirtumų lemia **rašymas į saugyklą (`SSTORE`)**:

| Operacija (EIP-2929 / EIP-3529) | Apytikslė kaina |
|---|---|
| Nauja saugyklos vieta: 0 → reikšmė (pirmą kartą transakcijoje) | ~22 100 gas |
| Esamos reikšmės keitimas: reikšmė → kita reikšmė | ~5 000 gas |
| Išvalymas: reikšmė → 0 | ~5 000 gas, bet dalis grąžinama (refund, ne daugiau 1/5 viso gasUsed) |
| ETH pervedimas iš sutarties (`call` su `value`) | +~9 000 gas |

**Pastebėjimai iš mūsų duomenų:**

1. **Rezervacija brangiausia (140 320)** iš įprastų veiksmų: įrašomos 4 naujos saugyklos vietos, o `state` keičiasi iš `Listed` (= 0) į `Reserved` (= 1) – tai irgi rašymas į tuščią vietą, iš viso ~5 × 22 100; išsaugomas įvykis su keturiais laukais, priimamas ETH, kviečiama `quote()` (vidinis skaitymas kainuoja gas, nes vyksta transakcijos viduje).
2. **Viena nauja saugyklos vieta ≈ 20–22 tūkst. gas** – tai matyti tiesiai iš rezultatų:
   - `confirmHandover` (2 naujos) − `markReturned` (1 nauja) = 75 105 − 54 663 = **20 442**;
   - `openDispute` v0.3 (2 naujos) − `openDispute` v0.2 (1 nauja) = 74 675 − 52 495 = **22 180** (v0.3 pridėtas `disputedAt` – žr. [ai-review.md](ai-review.md)).
   - `openDispute` ir `confirmHandover` keičia po 2 naujas vietas + `state`, todėl kainuoja beveik vienodai (74 675 ir 75 105).
3. **`resolveDispute` (78 583) vs `cancelReservation` (53 486):** abu išvalo `rentPaid` ir `depositHeld` ir įrašo lėšas į `pendingWithdrawals`, bet ginčo sprendimas įrašo **dvi** naujas `pendingWithdrawals` vietas (savininkui ir nuomininkui), o atšaukimas – vieną. Skirtumas 25 097 ≈ viena nauja vieta + papildomi patikrinimai (`require`, `_settle`).
4. **`withdraw()` pigiausias (30 433)** ir **vienodas abiem dalyviams**: išvaloma tik viena vieta (dalis gas grąžinama), o didžiąją dalį virš 21 000 sudaro ETH pervedimas. Abiem atvejais atliekamas lygiai tas pats darbas, todėl gasUsed sutampa, nors pervedamos sumos skiriasi (0.09 ir 0.07 ETH) – **gas nepriklauso nuo pervedamos sumos dydžio**.
5. **Diegimas (2 776 015)** – ~20 kartų brangesnis už bet kurį veiksmą, nes į grandinę įrašomas visas sutarties kodas (~200 gas už kiekvieną baitą). Optimizatoriaus įjungimas jį sumažintų – tai galima tolesnio tobulinimo kryptis.
6. **effectiveGasPrice kito kiekviename bloke** (0.98 → 0.87 → … → 0.27 gwei). Hardhat tinkle veikia EIP-1559: kai blokai beveik tušti (mažiau nei 50 % ribos), bazinis mokestis kiekviename bloke sumažėja iki 12,5 %. Todėl tas pats `withdraw()` su tuo pačiu gasUsed = 30 433 savininkui kainavo 0.0000136 ETH, o nuomininkui po vieno bloko – 0.0000119 ETH. **gasUsed parodo darbo kiekį, effectiveGasPrice – kainą už vienetą.**

## 4. Mokestis ≠ pervedama suma

Rezervacija – vienintelė transakcija, kuri pati perveda ETH (`value`). Skaičiai iš kvito:

```
gasUsed              = 140 320
effectiveGasPrice    = 870 434 221 wei (0.870434221 gwei)
mokestis             = gasUsed × effectiveGasPrice
                     = 140 320 × 870 434 221 = 122 139 329 890 720 wei = 0.00012213932989072 ETH
pervedama suma value = 0.13 ETH   (0.03 nuoma + 0.1 užstatas – atitenka SUTARČIAI)
iš viso nurašyta     = 0.13012213932989072 ETH
```

- **`value` (0.13 ETH)** – verslo logikos dalis: pinigai pereina į sutartį ir vėliau bus išmokėti savininkui / grąžinti nuomininkui.
- **Mokestis (≈0.000122 ETH)** – atlygis tinklui už transakcijos įvykdymą; jis neatitenka nei sutarčiai, nei kitam dalyviui ir nėra grąžinamas net jei transakcija atmetama (`revert`).
- Skriptas papildomai išmatuoja nuomininko balansą prieš ir po transakcijos – sumažėjimas tiksliai lygus `value + mokestis` (žr. [gas-rezultatai.md](gas-rezultatai.md)).
- MetaMask šias sumas taip pat rodo atskirai: „Amount“ (value) ir „Network fee“ – žr. [ekrano nuotrauką](img/02-rezervacija-metamask.png).

## 5. Duomenų skaitymas per `eth_call`

DApp visus duomenis skaito `view` funkcijomis: `getDetails()`, `pendingWithdrawals()`, `disputedAt()`, `quote()`. ethers.js jas automatiškai siunčia kaip **`eth_call`**. Skripte `getDetails()` iškviesta tiesiogiai per `eth_call`:

| | Prieš | Po |
|---|---|---|
| Bloko numeris | 12 | 12 |
| Kvietėjo balansas (ETH) | 9999.93982948017011348 | 9999.93982948017011348 |

Grąžinta: būsena `Completed`, daiktas „Kalnu dviratis“. `estimateGas` tam pačiam kvietimui – **45 056 gas**.

**Kodėl `eth_call` nesukuria transakcijos ir už jį nemokama, nors mazgas skaičiuoja:**

- `eth_call` vykdomas **tik tame mazge**, į kurį siunčiama užklausa: mazgas paleidžia EVM su esama būsena, gauna rezultatą ir **išmeta visus pakeitimus**. Niekas nepasirašoma, nesiunčiama į tinklą, neįtraukiama į bloką.
- Kadangi nėra transakcijos, nėra ir kam mokėti mokestį – bloko numeris ir balansas nepasikeitė (lentelė aukščiau).
- Skaičiavimas vis tiek vyksta: `estimateGas` parodo, kad tas pats kvietimas transakcijos forma kainuotų ~45 056 gas (21 000 bazė + ~12 saugyklos vietų skaitymas + eilutės `itemName` grąžinimas). Šį darbą atlieka mūsų mazgas – jam tai kainuoja procesoriaus laiką, bet ne gas mokestį.

**Palyginimas su būseną keičiančia transakcija:**

| | `eth_call` (`getDetails()`) | Transakcija (`reserve(3)`) |
|---|---|---|
| Pasirašoma piniginėje | Ne | Taip (MetaMask langas) |
| Siunčiama į tinklą / įtraukiama į bloką | Ne | Taip (blokas 3) |
| Keičia sutarties būseną | Ne (pakeitimai išmetami) | Taip (`Listed → Reserved`) |
| Gali pervesti ETH | Ne | Taip (`value` 0.13 ETH) |
| Mokestis | 0 | gasUsed × effectiveGasPrice = 0.000122 ETH |
| Rezultatas | Iš karto grąžinama reikšmė | Kvitas (`gasUsed`, įvykiai, bloko nr.) |

**Pastaba:** tos pačios `view` funkcijos, iškviestos **iš transakcijos vidaus**, kainuoja gas – pvz. `reserve()` viduje kviečiamas `quote()` įskaičiuotas į jos 140 320 gas.

## 6. Išvados

- Didžiąją dalį gas sąnaudų lemia **naujų saugyklos vietų įrašymas** (~22 100 gas kiekviena) – tai tiesiogiai matyti mūsų rezultatuose.
- Brangiausi veiksmai (be diegimo) – rezervacija ir ginčo sprendimas; pigiausias – lėšų atsiėmimas.
- Pull principas (`withdraw()`) kainuoja papildomą transakciją kiekvienam gavėjui (~30 tūkst. gas), bet yra saugesnis už automatinį pervedimą (žr. README 6 skyrių ir reentrancy testą).
- Visi skaitymai DApp'e (`getDetails` ir kt.) vartotojui nemokami.
