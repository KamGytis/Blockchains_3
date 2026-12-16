# DApp viešajame testiniame tinkle (Sepolia)

## 1. Rezultatai

| | |
|---|---|
| **Tinklas** | Ethereum Sepolia (chain ID 11155111) |
| **Sutartis** | [`0xa9a439D319a2827810Dc16fb56d5270b2C529E3D`](https://sepolia.etherscan.io/address/0xa9a439D319a2827810Dc16fb56d5270b2C529E3D) |
| **Kodo versija** | `v0.3` |
| **Savininkas** | `0xD25a649C93Ab063CA35356fe30f959120C680333` |
| **Arbitras** | `0x88C72E8c2cD4273BdCC88D1Fb18Fcb9904b4E3f3` |
| **Nuomininkas** | `0x549450be921F03b388dc4324a8C47A5b26765A13` |
| **Kainos** | 0.0001 ETH/d., užstatas 0.001 ETH (100 kartų mažesnės nei vietiniame tinkle, nes testinio ETH mažai) |

Scenarijus: rezervacija 3 d. (0.0003 nuoma + 0.001 užstatas) → perdavimas → grąžinimas → savininkas pareiškia 0.0005 ETH žalą → arbitras skiria 0.0003 ETH → abu atsiima lėšas.

**Visos transakcijos ir jų įvykiai:** [sutarties įvykiai Etherscan](https://sepolia.etherscan.io/address/0xa9a439d319a2827810dc16fb56d5270b2c529e3d#events) – iš ten atidaroma kiekviena transakcija (įskaitant 4–6, kurios dėl MetaMask *smart account* nerodomos skiltyje „Transactions“).

![Sutarties įvykiai Etherscan](img/sepolia-events.png)

| # | Veiksmas | Paskyra | Funkcija | Blokas | Transakcija | gasUsed | Gas kaina (gwei) | Mokestis (ETH) |
|---|---|---|---|---|---|---|---|---|
| 1 | Sutarties diegimas | Savininkas | `constructor` | 12351851 | [0xa27cc16a…8742](https://sepolia.etherscan.io/tx/0xa27cc16abe21cf7723d79b299845200af29deadbda3ce42d7925219c75ed8742) | 19 410 791 | 0.001337 | 0.0000260 |
| 2 | Rezervacija (value 0.0013 ETH) | Nuomininkas | `reserve(3)` | 12351864 | [0x616bf8dd…8d70](https://sepolia.etherscan.io/tx/0x616bf8dd2fa1a9e15327b7a5e2ff31d73adde208498595cc10dd85acc0138d70) | 580 120 | 1.500 | 0.000870 |
| 3 | Perdavimo patvirtinimas | Savininkas | `confirmHandover()` | 12351867 | [0xdda61b84…de6f](https://sepolia.etherscan.io/tx/0xdda61b84e12e81dcf15ff3a7c0badec2f16eac15569d278c52d41b10180bde6f) | 252 145 | 1.500 | 0.000378 |
| 4 | Grąžinimas | Nuomininkas | `markReturned()` ¹ | 12351869 | [0x96dd349d…3304](https://sepolia.etherscan.io/tx/0x96dd349dce1735e77ed99ffa200b15c5bb6cbb1622d75df6f1e440067bb03304) | 366 137 ¹ | 1.500 | 0.000549 |
| 5 | Žalos pareiškimas (0.0005 ETH) | Savininkas | `openDispute()` ¹ | 12351871 | [0x8f0217f8…89c4](https://sepolia.etherscan.io/tx/0x8f0217f8fa567b721494815bdb2f7ee55808700f0b06512a5c732f1d6a2189c4) | 474 099 ¹ | 1.500 | 0.000711 |
| 6 | Ginčo sprendimas (0.0003 ETH savininkui) | Arbitras | `resolveDispute()` ¹ | 12351874 | [0xd19565a6…ec62](https://sepolia.etherscan.io/tx/0xd19565a60d16e57841086b1e0bb9fcc6a09591a05c1ebbc9825ff0c6de49ec62) | 478 963 ¹ | 1.500 | 0.000719 |
| 7 | Lėšų atsiėmimas – **0.0006 ETH** | Savininkas | `withdraw()` | 12351875 | [0x8cc5e155…068a](https://sepolia.etherscan.io/tx/0x8cc5e155cd8c2680c790c9590bbc30223c95e0aecb2b2ee7266dd16bc691068a) | 33 431 | 1.500 | 0.0000502 |
| 8 | Lėšų atsiėmimas – **0.0007 ETH** | Nuomininkas | `withdraw()` | 12351876 | [0x9349598b…b1bc](https://sepolia.etherscan.io/tx/0x9349598bdc06c24c38d0db6a8d2a6725a5e9c1c4e6887995a2510a09eb63b1bc) | 33 431 | 1.500 | 0.0000502 |

¹ Šias transakcijas MetaMask išsiuntė per savo *smart account* (EIP-7702) delegacijos sutartį `0xdb9B…7dB3` (metodas `redeemDelegations`), kuri jau tada iškvietė mūsų sutarties funkciją. Jų gasUsed apima ir delegacijos mechanizmo sąnaudas (arbitro transakcija – tipo 4, su delegacijos nustatymu), todėl jų negalima tiesiogiai lyginti su vietiniu tinklu.

Lėšų paskirstymas (patikrinta pagal sutarties įvykius `Withdrawn` ir vidinius pervedimus):

| Dalyvis | Gavo | Iš ko |
|---|---|---|
| Savininkas | 0.0006 ETH (600 000 000 000 000 wei) | 0.0003 nuoma + 0.0003 arbitro skirta žala |
| Nuomininkas | 0.0007 ETH (700 000 000 000 000 wei) | 0.001 užstatas − 0.0003 žala |
| Sutartyje liko | 0 ETH | |

### Rezultatų paaiškinimas

- Ta pati v0.3 sutartis ir ta pati DApp veikia viešame tinkle – pakeistas tik tinklas MetaMask'e ir `frontend/src/contract.json` (sugeneruotas diegiant). Visas scenarijus (8 transakcijos, 3 skirtingos paskyros) atliktas per DApp.
- **Etherscan skiltis „Events“** rodo visus 7 sutarties įvykius (`Reserved`, `HandedOver`, `MarkedReturned`, `DisputeOpened`, `DisputeResolved`, 2 × `Withdrawn`). `Withdrawn` sumos 0.0006 ir 0.0007 ETH tiksliai atitinka sutarties logiką. Kol sutarties kodas nepatvirtintas Etherscan, įvykių pavadinimai rodomi spėti (`***`, pvz. „DisputeResolved(tokenId, timestamp)“) – reikšmės teisingos, tik pavadinimai paimti iš kitų sutarčių su tokiu pačiu įvykio parašu.
- **MetaMask smart account.** Transakcijos 4–6 nerodomos sutarties „Transactions“ sąraše, nes viršutinės transakcijos gavėjas – MetaMask delegacijos sutartis, o ne mūsų. Sutarčiai tai nieko nepakeitė: `msg.sender` buvo paskyros adresas, todėl teisių patikros (`onlyOwner`, `onlyRenter`, `onlyArbiter`) praėjo.
- **gasUsed Sepolia tinkle gerokai didesnis nei vietiniame** – nes Sepolia nuo 2026-10-06 veikia **Glamsterdam** atnaujinimas su naujomis gas kainomis (EIP-8037 – būsenos kūrimas, EIP-8038 – būsenos pasiekimas), o vietinis Hardhat jų dar neturi. Kuo daugiau naujos būsenos veiksmas kuria, tuo didesnis skirtumas:

| Veiksmas | Naujos būsenos | Vietinis Hardhat | Sepolia | Pokytis |
|---|---|---|---|---|
| Diegimas | sutarties kodas + kintamieji | 2 776 015 | 19 410 791 | ×7,0 |
| `reserve(3)` | 5 naujos saugyklos vietos | 140 320 | 580 120 | ×4,1 |
| `confirmHandover()` | 2 naujos vietos | 75 105 | 252 145 | ×3,4 |
| `withdraw()` | nėra (tik išvaloma) | 30 433 | 33 431 | +9,9 % (+2 998) |

  `withdraw()` nekuria naujos būsenos, todėl pabrango tik tiek, kiek padidėjo būsenos pasiekimo ir rašymo kainos (EIP-8038) – ir vienodai abiem dalyviams (33 431).
- **Gas kiekis ir gas kaina – skirtingi dalykai.** Diegimas sunaudojo daugiausia gas (19,4 mln.), bet kainavo **mažiausiai** (0.000026 ETH), nes tuo metu gas kaina buvo tik 0.0013 gwei. Kitoms transakcijoms kaina buvo ~1.5 gwei, todėl `reserve` (580 tūkst. gas) kainavo ~33 kartus daugiau nei diegimas.
- **gasLimit ≠ gasUsed.** Pvz. savininko `withdraw()`: MetaMask nustatė gasLimit 42 657, sunaudota 33 431 (78 %). Mokestis skaičiuojamas tik nuo sunaudoto: 33 431 × 1.500349751 gwei = 0.0000501582 ETH (sutampa su Etherscan).
- **`value` ≠ mokestis.** Rezervacijoje nuomininkas pervedė 0.0013 ETH sutarčiai (value) ir atskirai sumokėjo 0.00087 ETH mokesčio tinklui.
- Transakcijos patvirtinamos per ~12 s (Sepolia bloko laikas), todėl DApp ilgiau rodo „laukiama patvirtinimo bloke…“.

## 2. Pasiruošimas

### Kodėl ne Hardhat paskyros

Hardhat testinių paskyrų (#0–#19) privatūs raktai yra **vieši** – juos žino visi. Bet koks ETH, nusiųstas į šiuos adresus viešame tinkle, gali būti akimirksniu „nušluotas“ automatinių robotų. Todėl Sepolia naudojamos **atskiros MetaMask paskyros**.


### Paskyros ir testinis ETH

1. MetaMask → tinklų sąrašas → įjunkite **Show test networks** → pasirinkite **Sepolia**.
2. MetaMask'e paruoškite 3 savo paskyras (pvz. *Account 1, 2, 3* iš „Wallet 1“) ir pervadinkite: **Sepolia Savininkas**, **Sepolia Arbitras**, **Sepolia Nuomininkas**.
3. Gaukite testinio ETH į **Sepolia Savininkas** paskyrą, pvz.:
   - [Google Cloud Web3 faucet](https://cloud.google.com/application/web3/faucet/ethereum/sepolia) – 0.05 ETH, reikia Google paskyros;
   - [Alchemy faucet](https://www.alchemy.com/faucets/ethereum-sepolia) – 0.1 ETH per parą; paskyroje Ethereum mainnet tinkle turi būti bent 0.001 tikro ETH ir transakcijų istorija;
   - [QuickNode faucet](https://faucet.quicknode.com/ethereum/sepolia).
4. Iš Savininko MetaMask'e (**Send**) nusiųskite: **~0.01 ETH Nuomininkui** ir **~0.005 ETH Arbitrui** (jiems reikia ETH transakcijų mokesčiams; nuomininkui – ir 0.0013 ETH rezervacijai).

Kiek reikės: diegimas ~2,8 mln. gas (dažniausiai 0.003–0.03 ETH, priklauso nuo Sepolia gas kainos), kiti veiksmai – po 30–140 tūkst. gas. Jei diegimui neužteks – gaukite daugiau iš kito faucet.

### `.env` failas

```powershell
npm install --save-dev dotenv
copy .env.example .env
```

`.env` faile užpildykite:

| Kintamasis | Iš kur |
|---|---|
| `SEPOLIA_RPC_URL` | Palikite `https://ethereum-sepolia-rpc.publicnode.com` arba įrašykite Alchemy / Infura adresą su savo API raktu |
| `DEPLOYER_PRIVATE_KEY` | MetaMask → **Sepolia Savininkas** → ⋮ → Account details → **Show private key** |
| `ARBITER_ADDRESS` | **Sepolia Arbitras** paskyros adresas (ne raktas!) |

Patikrinkite, kad `.env` **nepateks į Git**:

```powershell
git status
```

`.env` sąraše būti **neturi** (jis yra `.gitignore`). Į Git keliamas tik `.env.example`.

## 3. Diegimas ir scenarijus

```powershell
npx hardhat test                                          # pirmiausia – 34 passing
npx hardhat run scripts/deploy.js --network sepolia
```

Išvestis parodys sutarties adresą ir Etherscan nuorodą (diegimas užtrunka ~15–30 s). `frontend/src/contract.json` perrašomas Sepolia adresu ir `chainId: 11155111`.

**Neprivaloma – sutarties kodo patvirtinimas Etherscan** (tada Etherscan rodys kodą ir iškoduotus įvykius). Reikia `ETHERSCAN_API_KEY` `.env` faile; komandą su teisingais argumentais atspausdina diegimo skriptas:

```powershell
npx hardhat verify --network sepolia <ADRESAS> <ARBITRAS> "Kalnu dviratis" 100000000000000 1000000000000000
```

**DApp:**

```powershell
cd frontend
npm run dev
```

1. MetaMask'e pasirinkite **Sepolia** ir prijunkite visas 3 Sepolia paskyras prie `localhost:5173` (☰ → All Permissions).
2. Puslapyje turi būti „Tinklas: **Sepolia**“.
3. Atlikite scenarijų iš 1 skyriaus lentelės (2–8). Po kiekvienos transakcijos spauskite **„Žiūrėti Etherscan ↗“** ir nukopijuokite nuorodą į lentelę; `gasUsed` matysite pranešime arba Etherscan.
4. Etherscan sutarties puslapyje atidarykite skiltį **Events** ir padarykite ekrano nuotrauką.

## 4. Grįžimas prie vietinio tinklo

```powershell
npx hardhat node                                          # 1 terminalas
npx hardhat run scripts/deploy.js --network localhost     # 2 terminalas
```

Diegimas į `localhost` vėl perrašo `frontend/src/contract.json`, ir DApp dirba su vietiniu tinklu. Sepolia sutartis lieka tinkle – prie jos galima grįžti tiesiog vėl paleidus diegimą į Sepolia arba rankiniu būdu įrašius jos adresą į `contract.json`.
