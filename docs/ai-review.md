# v0.3 – DI peržiūra ir patobulinimas

## 1. Įrankis ir eiga

| | |
|---|---|
| **DI įrankis** | Claude Opus 5.5 (Anthropic), claude.ai aplinka su galimybe paleisti kodą |
| **Data** | 2026-12-16 |
| **Palyginimo bazė** | žyma `v0.2` |
| **Pateikta įrankiui** | `contracts/Rental.sol`, `frontend/src/main.js`, `frontend/index.html`, `frontend/src/style.css`, `README.md`, `docs/EKRANVAIZDZIAI.md` ir užduoties formuluotė |

**DI naudojimas ankstesniuose etapuose.** DI (tas pats įrankis) buvo naudotas ir v0.1–v0.2 etapuose: READMEmd, EKRANVAIZDZIAI.md ir diagramu patikrinimi.

### Pasirinktos tobulinimo kryptys

| Kryptis | Kodėl pasirinkta |
|---|---|
| **A. Sutarties logika** – ar yra būsenų, kuriose lėšos gali „užstrigti“, ar teisės ir saugumas patikrinti | README 7 skyriuje pačių užfiksuotas apribojimas: *„Arbitras nesprendžia ginčo → lėšos lieka užrakintos“* |
| **B. Sąsajos duomenų skaitymas ir klaidų apdorojimas** | Rankinio testavimo metu (v0.2) pastebėta: perkrovus `hardhat node`, sąsaja po sėkmingos transakcijos rodydavo **seną** būseną ir kitą nuomininką |

### Užklausa

Pateikta kartu su visais aukščiau išvardytais failais (pažodžiui):

> Naudok šias patobulinimo kryptis A. Sutarties logika: ginčas gali „užstrigti“., B. Sąsaja: pasenę duomenys iš MetaMask.

Kontekstas, kuris buvo duotas: užduoties 5 skyriaus reikalavimai (≥2 kryptys, pasiūlymų vertinimas, bent vieno pasiūlymo įrodymas testu, v0.2 ir v0.3 palyginimas tais pačiais testais), pastebėtos MetaMask problemos (nonce, talpykla po `hardhat node` perkrovimo) ir jų ekrano nuotraukos.

## 2. DI pasiūlymai ir jų vertinimas

> Stulpelį „Sprendimas“ ir pagrindimą peržiūrėjau ir su juo sutinku <!-- PATIKRINKITE: perskaitykite kiekvieną eilutę; jei nesutinkate, pakeiskite sprendimą ir pagrindimą savais žodžiais -->

### A. Sutarties logika

| ID | DI pasiūlymas / radinys | Svarba | Sprendimas | Pagrindimas |
|---|---|---|---|---|
| **A1** | Būsenoje `Disputed` vienintelis išėjimas – `resolveDispute()`, kurį gali kviesti tik arbitras. Jei arbitras nereaguoja (prarado raktą, neaktyvus), **nuomos mokestis ir visas užstatas lieka sutartyje amžinai**. Siūloma: ginčo terminas `DISPUTE_PERIOD`, po kurio savininkas arba nuomininkas gali užbaigti ginčą numatytuoju sprendimu. | Aukšta | ✅ **Priimta** | Tai realus lėšų praradimo scenarijus, patvirtintas bandymu (žr. 3.2). Visoms kitoms būsenoms jau buvo „išėjimas“, jei kita šalis nereaguoja – `Disputed` buvo vienintelė išimtis. |
| A1a | Numatytasis sprendimas, kai arbitras nereaguoja: (a) žala nepripažįstama – nuoma savininkui, visas užstatas nuomininkui; (b) pareikalauta žala savininkui; (c) dalijama per pusę. | – | ✅ **Pasirinktas (a)** | Žalą pareiškia savininkas, todėl jam tenka įrodinėjimo našta; nepatvirtintas reikalavimas neturėtų būti patenkintas. (b) leistų savininkui pareikšti didžiausią žalą ir tiesiog laukti; (c) – savavališka taisyklė. Savininkas vis tiek gauna visą nuomos mokestį. |
| A1b | Terminas 7 dienos (`DISPUTE_PERIOD = 7 days`). | – | ✅ Priimta | Pakankamai ilgas arbitrui, bet neriboja lėšų ilgam. Ilgesnis nei `CONFIRM_PERIOD` (3 d.), nes arbitrui reikia laiko išsiaiškinti. |
| A1c | Pavėlavęs arbitras vis dar gali spręsti, kol nė viena šalis neužbaigė ginčo. | – | ✅ Priimta | Arbitro sprendimas pagrįstesnis už numatytąjį; terminas tik suteikia teisę šalims užbaigti, bet neatima jos iš arbitro. |
| A1d | Įtraukti `disputedAt` į `getDetails()`. | Žema | ❌ **Atmesta** | Bandant pridėti 13-ą grąžinamą reikšmę, kompiliatorius meta `Stack too deep`. Vietoj to sąsaja skaito atskiru `public` getteriu `disputedAt()`; `getDetails()` ABI lieka toks pat kaip v0.2. |
| **A2** | `withdraw()` siunčia ETH per `call` – pridėti OpenZeppelin `ReentrancyGuard` (`nonReentrant`). | Vidutinė | ❌ **Atmesta**, bet **patikrinta bandymu** | `withdraw()` jau laikosi Checks-Effects-Interactions: `pendingWithdrawals[msg.sender] = 0` įvykdomas **prieš** pervedimą, todėl pakartotinis įėjimas randa 0 ir atmetamas. Papildoma priklausomybė ir papildomos gas sąnaudos kiekvienam atsiėmimui nieko nepridėtų. Saugumas įrodytas testu su piktavališka sutartimi (žr. 3.3). |
| **A3** | Trūksta `SPDX-License-Identifier` (kompiliatoriaus įspėjimas). | Žema | ✅ Priimta | Trivialu, pašalina įspėjimą. |
| A4 | Leisti pakeisti arbitrą (jei jis prarado raktą). | Žema | ❌ Atmesta | Kas galėtų jį keisti? Savininkas – tada galėtų pasiskirti „savo“ arbitrą ginčo metu. A1 problemą išsprendžia saugiau. |
| A5 | `updateTerms()` gali pakeisti kainą tarp nuomininko `quote()` ir `reserve()` (front-running). | Žema | ❌ Atmesta (pakeitimų nereikia) | Jau apsaugota: `reserve()` reikalauja `msg.value == quote(_days)`, todėl pasikeitus kainai transakcija atmetama, nuomininkas nieko nepraranda. |
| A6 | Savininkas gali piktnaudžiauti `openDispute()`, kad atidėtų užstato grąžinimą. | Žema |  Iš dalies išspręsta per A1 | Po A1 toks delsimas apribotas 7 d., o numatytasis sprendimas savininkui nenaudingas. |

### B. Sąsaja

| ID | DI pasiūlymas / radinys | Svarba | Sprendimas | Pagrindimas |
|---|---|---|---|---|
| **B1** | Priežastis, kodėl rodomi seni duomenys: visi skaitymai (`getDetails`, `pendingWithdrawals`, `getBlock`) eina per MetaMask, o MetaMask talpina `eth_call` rezultatus pagal **bloko numerį**. Perkrovus `hardhat node`, blokų numeracija prasideda iš naujo, ir tame pačiame numeryje grąžinamas senos grandinės atsakymas. Siūloma: vietiniame tinkle skaityti tiesiai iš Hardhat (`ethers.JsonRpcProvider("http://127.0.0.1:8545")`), MetaMask palikti tik transakcijoms pasirašyti. | Aukšta | ✅ **Priimta** | Atitinka pastebėtą elgesį (problema kartodavosi būtent ties tais pačiais blokų numeriais). Kituose tinkluose (pvz. Sepolia) skaitoma per MetaMask kaip anksčiau. |
| **B2** | Sąsaja atsinaujina tik po **savo** veiksmo arba paskyros keitimo. Jei kitas dalyvis (kitame naršyklės lange / kompiuteryje) atlieka veiksmą, duomenys pasensta. Siūloma: klausytis naujų blokų (`reader.on("block", …)`) ir atnaujinti. | Vidutinė | ✅ **Priimta** | Patvirtinta bandymu (žr. 3.4): v0.2 savininko langas po 8 s vis dar rodo `Listed`, nors būsena `Reserved`. Atnaujinimas praleidžiamas, kol vyksta transakcija (`busy`), kad mygtukai neįsijungtų per anksti. |
| **B3** | `sendTx()` atnaujinimo klaidą tik išveda į konsolę – vartotojas nemato, kad duomenys nenuskaityti. | Žema | ✅ Priimta | Nauja `safeRefresh()` rodo suprantamą žinutę („Patikrinkite, ar veikia Hardhat node ir ar sutartis įdiegta“). |
| B4 | Ginčo termino (A1) palaikymas sąsajoje: mygtukas „Užbaigti ginčą“, terminas „Kitas žingsnis“ tekste, užuomina. | – | ✅ Priimta | Be jo A1 nebūtų pasiekiamas per DApp (užduotis reikalauja, kad veiksmai būtų per sąsają). |
| B5 | Pridėti TypeScript / sąsajos testų karkasą (Vitest, Playwright). | Žema | ❌ Atmesta | Užduotis reikalauja automatinių **sutarties** testų ir rankinio DApp patikrinimo; papildomas karkasas – nebūtinas darbas šiam etapui. |

## 3. Įgyvendinimas ir įrodymai

### 3.1 Pakeisti failai

| Failas | Pakeitimas |
|---|---|
| `contracts/Rental.sol` | `DISPUTE_PERIOD`, `disputedAt`, `finalizeDisputeAfterTimeout()`, įvykis `DisputeTimedOut`, SPDX |
| `test/Rental.test.js` | +8 testai: 7 ginčo terminui, 1 reentrancy atakai |
| `contracts/test/ReentrantRenter.sol` | Piktavališka sutartis tik testams |
| `scripts/v03/locked-funds-demo.js` | Atkuriamas bandymas: kas nutinka lėšoms, kai arbitras nereaguoja |
| `scripts/v03/gas-compare.js` | gasUsed matavimas abiem versijoms |
| `frontend/src/main.js` | Skaitymas per `JsonRpcProvider`, automatinis atnaujinimas, `safeRefresh()`, ginčo termino mygtukas |
| `frontend/index.html` | Mygtukas „Užbaigti ginčą (arbitras nereaguoja) ⏱“ ir užuomina |

### 3.2 A1 įrodymas – atkuriamas bandymas

```bash
npx hardhat run scripts/v03/locked-funds-demo.js
```

Scenarijus: rezervacija 3 d. (0.13 ETH) → perdavimas → grąžinimas → savininkas pareiškia 0.05 ETH žalą → **arbitras nereaguoja 365 dienas**.

**v0.2:**
```
  savininkas: confirmReturn()                      ✘ Netinkama busena
  nuomininkas: finalizeAfterTimeout()              ✘ Netinkama busena
  savininkas: withdraw()                           ✘ Nera ka atsiimti
  nuomininkas: withdraw()                          ✘ Nera ka atsiimti
  finalizeDisputeAfterTimeout()                    – funkcijos nėra (v0.2)
Rezultatas: būsena Disputed, sutartyje liko 0.13 ETH
```

**v0.3:**
```
  nuomininkas: finalizeDisputeAfterTimeout()       ✔ pavyko
  savininkas: withdraw()                           ✔ pavyko
  nuomininkas: withdraw()                          ✔ pavyko
Rezultatas: būsena Completed, sutartyje liko 0.0 ETH
```

### 3.3 A1 ir A2 įrodymas – automatiniai testai

Nauji testai (`test/Rental.test.js`):

| Testas | Ką įrodo |
|---|---|
| pradedant ginčą įrašomas jo laikas | `disputedAt` nustatomas |
| prieš DISPUTE_PERIOD ginčo užbaigti negalima | Arbitras turi visą terminą |
| po DISPUTE_PERIOD nuomininkas užbaigia: nuoma savininkui, visas užstatas nuomininkui | **Lėšos nebeužstringa**; sutarties balansas po atsiėmimų = 0 |
| po DISPUTE_PERIOD ginčą gali užbaigti ir savininkas | Abi šalys turi teisę |
| svetimas ir arbitras ginčo per terminą užbaigti negali | Teisių tikrinimas |
| pavėlavęs arbitras dar gali spręsti…; po užbaigimo – nebe | A1c taisyklė, dvigubo išmokėjimo nėra |
| ginčo užbaigti negalima, jei ginčo nėra | Būsenos tikrinimas |
| piktavališka sutartis negali atsiimti lėšų du kartus | **A2**: reentrancy bandymas įvyko (`reentryAttempts = 1`), bet nepavyko (`reentrySucceeded = false`), sutarties balansas 0 |

### 3.4 B1 ir B2 įrodymas

**B2 – automatinis atnaujinimas** (bandymas naršyklėje su dviem langais: Nuomininkas ir Savininkas; Nuomininkas rezervuoja, Savininko lange nieko nespaudžiama):

| Versija | Savininko lange po 8 s | Tikroji būsena |
|---|---|---|
| v0.2 | `Listed` ❌ | `Reserved` |
| v0.3 | `Reserved` ✅ (aktyvūs „Patvirtinti perdavimą“, „Atšaukti rezervaciją“) | `Reserved` |

Tame pačiame bandyme v0.3 sąsaja visą ginčo eigą atliko be klaidų: ginčas → laiko prasukimas 8 d. → Nuomininko lange pats atsirado „Arbitras laiku nesprendė. Galite užbaigti ginčą…“ → „Užbaigti ginčą“ → „Atsiimti lėšas“ (0.1 ETH).

**B1 – MetaMask talpykla** (rankinis bandymas su tikru MetaMask):

1. Įdiegti sutartį, atlikti kelias transakcijas (pvz. rezervacija → atšaukimas).
2. Sustabdyti ir vėl paleisti `npx hardhat node`, įdiegti sutartį iš naujo, MetaMask'e išvalyti veiklos duomenis (nonce).
3. **Nedarant** `hardhat_mine`, pakartoti tiek pat transakcijų.

| Versija | Rezultatas |
|---|---|
| v0.2 | Po 4-osios transakcijos rodoma **senos** grandinės būsena (`Cancelled`, kitas nuomininkas) – žr. ekrano nuotraukas iš testavimo |
| v0.3 | <!-- PATIKRINKITE RANKINIU BŪDU ir įrašykite: ar rodoma teisinga būsena? --> |

## 4. v0.2 ir v0.3 palyginimas

### Tie patys testai, tos pačios pradinės sąlygos

| Paleidimas | Rezultatas |
|---|---|
| v0.2 sutartis + v0.2 testai | **26 passing** |
| v0.3 sutartis + v0.2 testai | **26 passing** – senas elgesys nepakito |
| v0.3 sutartis + v0.3 testai | **34 passing** |
| **v0.2 sutartis + v0.3 testai** | **27 passing, 7 failing** – visi 7 ginčo termino testai nepraeina (`finalizeDisputeAfterTimeout is not a function`), reentrancy testas praeina |

### Faktinis gasUsed (vidinis Hardhat tinklas, tas pats scenarijus, `scripts/v03/gas-compare.js`)

| Veiksmas | v0.2 | v0.3 | Pokytis |
|---|---|---|---|
| Sutarties diegimas | 2 580 886 | 2 775 943 | **+195 057** (+7.6 %) |
| `reserve` | 140 342 | 140 320 | −22 |
| `confirmHandover` | 75 172 | 75 105 | −67 |
| `markReturned` | 54 663 | 54 663 | 0 |
| `openDispute` | 52 495 | 74 675 | **+22 180** (+42 %) – naujas `disputedAt` įrašas (nauja saugyklos vieta) |
| `resolveDispute` | 78 583 | 78 583 | 0 |
| `withdraw` | 30 433 | 30 433 | 0 |
| `finalizeDisputeAfterTimeout` | – | 78 903 | nauja funkcija |

Smulkūs `reserve` / `confirmHandover` pokyčiai greičiausiai atsiranda dėl to, kad pridėjus funkciją pasikeitė funkcijų parinkimo (selector) tvarka sukompiliuotame kode.

### Išvada

| | |
|---|---|
| **Pagerėjo** | Lėšos nebegali užstrigti ginčo būsenoje (įrodyta testais ir bandymu: v0.2 – 0.13 ETH lieka užrakinta, v0.3 – 0). Sąsaja nebepriklauso nuo MetaMask talpyklos vietiniame tinkle ir pati atsinaujina, kai veiksmą atlieka kitas dalyvis. Atnaujinimo klaidos rodomos vartotojui. Pašalintas kompiliatoriaus įspėjimas. |
| **Nepasikeitė** | Visas v0.2 elgesys (26 testai praeina be pakeitimų). `getDetails()` ABI. Reentrancy apsauga – ji jau buvo pakankama, tai dabar įrodyta testu, o papildomas `ReentrancyGuard` atmestas. |
| **Pablogėjo** | `openDispute` brangesnis +22 180 gas, diegimas +195 057 gas. Sąsaja kas ~4 s siunčia užklausą į Hardhat node (naujų blokų tikrinimas) – vietiniame tinkle nereikšminga. Sutartis tapo sudėtingesnė (+1 būsenos išėjimas, +1 terminas), todėl dokumentacijoje reikia daugiau paaiškinti. |

Pakeitimai atlikti atskirais Git įrašais po žymos `v0.2`; v0.2 versiją galima paleisti `git checkout v0.2`.
