# Gas analizės rezultatai (sugeneruota)

Sugeneravo `scripts/gas-analysis.js` · 2026-12-16T17:56:44.998Z

| | |
|---|---|
| Tinklas | localhost (chain ID 31337) |
| Sutartis (A scenarijus) | `0x0165878A594ca255338adfa4d48449f69242Eb8F` |
| Kainos | 0.01 ETH/d., užstatas 0.1 ETH, nuoma 3 d. |

| Veiksmas | Funkcija | Kokius duomenis keičia | Blokas | gasLimit | **gasUsed** | effectiveGasPrice (gwei) | Mokestis (ETH) | value (ETH) |
|---|---|---|---|---|---|---|---|---|
| Sutarties diegimas | `constructor(...)` | Įrašomas sutarties kodas; owner/arbiter (immutable – kode), itemName, pricePerDay, deposit, state | 15 | 16 777 216 | **2 776 015** | 1.140908391 | 0.003167178807041865 | 0.0 |
| Rezervacija | `reserve(3)` | renter, rentalDays, rentPaid, depositHeld: 0 → reikšmė (4 naujos saugyklos vietos); state; gauna ETH | 16 | 16 777 216 | **140 320** | 1.124924692 | 0.00015784943278144 | 0.13 |
| Perdavimo patvirtinimas | `confirmHandover()` | startTime, dueTime: 0 → reikšmė (2 naujos vietos); state | 17 | 16 777 216 | **75 105** | 1.109382145 | 0.000083320146000225 | 0.0 |
| Grąžinimas | `markReturned()` | returnedAt: 0 → reikšmė (1 nauja vieta); state | 18 | 16 777 216 | **54 663** | 1.095743607 | 0.000059896632789441 | 0.0 |
| Žalos pareiškimas | `openDispute(0.05 ETH)` | claimedDamage, disputedAt: 0 → reikšmė (2 naujos vietos); state | 19 | 16 777 216 | **74 675** | 1.083797463 | 0.000080932575549525 | 0.0 |
| Ginčo sprendimas | `resolveDispute(0.03 ETH)` | rentPaid, depositHeld: reikšmė → 0 (grąžinama dalis gas); pendingWithdrawals[owner], [renter]: 0 → reikšmė; state | 20 | 16 777 216 | **78 583** | 1.073348854 | 0.000084346972993882 | 0.0 |
| Lėšų atsiėmimas (savininkas) | `withdraw()` | pendingWithdrawals[owner]: reikšmė → 0; ETH pervedimas savininkui | 21 | 16 777 216 | **30 433** | 1.064204264 | 0.000032386928366312 | 0.0 |
| Lėšų atsiėmimas (nuomininkas) | `withdraw()` | pendingWithdrawals[renter]: reikšmė → 0; ETH pervedimas nuomininkui | 22 | 16 777 216 | **30 433** | 1.056186873 | 0.000032142935106009 | 0.0 |
| Rezervacijos atšaukimas | `cancelReservation()` | rentPaid, depositHeld: reikšmė → 0; pendingWithdrawals[renter]: 0 → reikšmė; state | 25 | 16 777 216 | **53 486** | 1.038169409 | 0.000055527529009774 | 0.0 |

## Mokesčio pavyzdys – rezervacija

```
gasUsed              = 140320
effectiveGasPrice    = 1124924692 wei (1.124924692 gwei)
mokestis             = gasUsed × effectiveGasPrice = 157849432781440 wei = 0.00015784943278144 ETH
pervedama suma value = 130000000000000000 wei = 0.13 ETH
iš viso nurašyta     = 0.13015784943278144 ETH
balanso pokytis      = 0.13015784943278144 ETH (išmatuota prieš ir po transakcijos)
```

## eth_call – getDetails()

| | Prieš | Po |
|---|---|---|
| Bloko numeris | 25 | 25 |
| Nuomininko balansas (ETH) | 9999.908865728091982101 | 9999.908865728091982101 |

Grąžinta: būsena **Completed**, daiktas „Kalnu dviratis“. `estimateGas` tam pačiam kvietimui: **45056** gas – tiek kainuotų, jei tai būtų transakcija, bet už `eth_call` nemokama.
