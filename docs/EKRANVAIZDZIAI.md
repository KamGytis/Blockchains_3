# Ekrano nuotraukos

Turinys:
- [A. Sėkminga nuomos eiga](#a-sėkminga-nuomos-eiga) (nuotraukos 01–15)
- [B. Ginčas dėl žalos](#b-ginčas-dėl-žalos) (nuotraukos 16–21)
- [C. Atšaukimas ir klaidų apdorojimas](#c-atšaukimas-ir-klaidų-apdorojimas) (nuotraukos 22–27)
- [D. Telefono vaizdas](#d-telefono-vaizdas) (nuotrauka 28)

## A. Sėkminga nuomos eiga

Rankinis DApp patikrinimas su MetaMask vietiniame Hardhat tinkle (chain ID 31337).
Dalyviai: **Savininkas** – Hardhat #0 (`0xf39F…2266`), **Nuomininkas** – Hardhat #2 (`0x3C44…93BC`),
**Arbitras** – Hardhat #1 (`0x7099…79C8`).

Scenarijus: nuoma 5 dienoms (0.05 ETH nuoma + 0.1 ETH užstatas) → perdavimas → grąžinimas be žalos →
abu dalyviai atsiima lėšas.

| # | Žingsnis | Paskyra | Sutarties funkcija | Būsena po | gasUsed |
|---|---|---|---|---|---|
| 1–3 | Rezervacija | Nuomininkas | `reserve(5)` + 0.15 ETH | Reserved | 140 342 |
| 4–6 | Perdavimo patvirtinimas | Savininkas | `confirmHandover()` | Active | 75 172 |
| 7–8 | Grąžinimas | Nuomininkas | `markReturned()` | Returned | 54 663 |
| 9–10 | Grąžinimo patvirtinimas | Savininkas | `confirmReturn()` | Completed | 76 059 |
| 11–12 | Lėšų atsiėmimas (0.05 ETH) | Savininkas | `withdraw()` | Completed | 30 433 |
| 13–15 | Lėšų atsiėmimas (0.1 ETH) | Nuomininkas | `withdraw()` | Completed | 30 433 |

### 1. Rezervacija (Nuomininkas)

Prieš rezervaciją paskyra dar nėra nuomos dalyvė („Svetimas“). Forma iš karto parodo mokėtiną sumą.

![Rezervacijos forma](img/01-svetimas-rezervacijos-forma.png)

MetaMask prašo patvirtinti 0.15 ETH pervedimą į sutartį.

![Rezervacija MetaMask lange](img/02-rezervacija-metamask.png)

Po patvirtinimo būsena tampa **Reserved**, o paskyra – **Nuomininkas**. Nuomininkas gali atšaukti rezervaciją.

![Rezervuota – nuomininko vaizdas](img/03-rezervuota-nuomininkas.png)

### 2. Perdavimas (Savininkas)

Savininkas mato tik savo veiksmus; aktyvūs „Patvirtinti perdavimą“ ir „Atšaukti rezervaciją“.

![Rezervuota – savininko vaizdas](img/04-rezervuota-savininkas.png)

![Perdavimo patvirtinimas MetaMask lange](img/05-perdavimas-metamask.png)

Būsena **Active**, nustatytas grąžinimo terminas; parodyta, nuo kada savininkas galėtų pasiimti užstatą.

![Perduota – savininko vaizdas](img/06-perduota-savininkas.png)

### 3. Grąžinimas (Nuomininkas)

![Grąžinimas MetaMask lange](img/07-grazinimas-metamask.png)

Būsena **Returned** – savininkas gali patvirtinti grąžinimą arba pareikšti žalą.

![Grąžinta – savininko vaizdas](img/08-grazinta-savininkas.png)

### 4. Grąžinimo patvirtinimas (Savininkas)

![Grąžinimo patvirtinimas MetaMask lange](img/09-grazinimo-patvirtinimas-metamask.png)

Būsena **Completed**: savininkui priklauso 0.05 ETH nuomos.

![Baigta – savininko vaizdas](img/10-baigta-savininkas.png)

### 5. Lėšų atsiėmimas

Savininkas atsiima 0.05 ETH (pull principu – `withdraw()`).

![Atsiėmimas – savininkas, MetaMask](img/11-atsiemimas-savininkas-metamask.png)

![Atsiimta – savininkas](img/12-atsiimta-savininkas.png)

Nuomininkas atsiima grąžintą 0.1 ETH užstatą.

![Baigta – nuomininko vaizdas](img/13-baigta-nuomininkas.png)

![Atsiėmimas – nuomininkas, MetaMask](img/14-atsiemimas-nuomininkas-metamask.png)

![Atsiimta – nuomininkas](img/15-atsiimta-nuomininkas.png)

## B. Ginčas dėl žalos

Atskiras nuomos ciklas su nauja sutarties kopija (diegimas iš naujo).
Scenarijus: nuoma 6 dienoms (0.06 ETH nuoma + 0.1 ETH užstatas) → perdavimas → grąžinimas →
savininkas pareiškia **0.05 ETH** žalą → arbitras skiria savininkui **0.03 ETH**.

| # | Žingsnis | Paskyra | Sutarties funkcija | Būsena po | gasUsed |
|---|---|---|---|---|---|
| 16–17 | Žalos pareiškimas | Savininkas | `openDispute(0.05 ETH)` | Disputed | 52 495 |
| 18–19 | Ginčo sprendimas | Arbitras | `resolveDispute(0.03 ETH)` | Completed | 78 583 |
| 20–21 | Lėšų atsiėmimas (0.09 ETH) | Savininkas | `withdraw()` | Completed | – |

Lėšų paskirstymas po ginčo:

| Dalyvis | Suma | Iš ko |
|---|---|---|
| Savininkas | 0.09 ETH | 0.06 nuoma + 0.03 arbitro skirta žala |
| Nuomininkas | 0.07 ETH | 0.1 užstatas − 0.03 žala |

### 1. Žalos pareiškimas (Savininkas)

Būsenoje **Returned** savininkas vietoj „Patvirtinti grąžinimą“ įveda žalos sumą (ne didesnę už užstatą)
ir spaudžia „Pareikšti žalą“.

![Žalos pareiškimas MetaMask lange](img/16-zalos-pareiskimas-metamask.png)

Būsena **Disputed** – proceso juostoje ketvirtas etapas pažymėtas kaip „Ginčas“, savininkas laukia arbitro sprendimo.

![Ginčas – savininko vaizdas](img/17-gincas-savininkas.png)

### 2. Ginčo sprendimas (Arbitras)

Arbitras mato tik savo veiksmus: kiek pareikalavo savininkas ir laukelį sprendimui (0–0.05 ETH).

![Ginčas – arbitro vaizdas](img/18-gincas-arbitras.png)

Arbitras skiria 0.03 ETH – nuoma baigta (**Completed**). Arbitrui pačiam lėšų nepriklauso.

![Ginčas išspręstas – arbitro vaizdas](img/19-gincas-isspresta-arbitras.png)

### 3. Lėšų atsiėmimas po ginčo

Savininkui priklauso 0.09 ETH (nuoma + arbitro skirta žalos dalis).

![Po ginčo – savininko vaizdas](img/20-po-gincio-savininkas.png)

![Atsiėmimas po ginčo – MetaMask](img/21-atsiemimas-po-gincio-metamask.png)

## C. Atšaukimas ir klaidų apdorojimas

| # | Atvejis | Paskyra | Kas vyksta | Rezultatas |
|---|---|---|---|---|
| 22–24 | Rezervacijos atšaukimas | Nuomininkas | `cancelReservation()`, tada `withdraw()` | Cancelled, grąžinta visa suma 0.16 ETH (gas 53 486 + 30 433) |
| 25 | Neleistinas veiksmas | Nuomininkas | „Patvirtinti perdavimą“ (tik savininko teisė) | Sutartis atmeta: „Tik savininkas“, būsena nepakinta |
| 26 | Atmetimas piniginėje | Savininkas | MetaMask lange paspaudžiama **Cancel** | „atšaukta piniginėje“, nieko neįvyksta |
| 27 | Netinkama įvestis | Arbitras | Įvesta 0.07 ETH, kai pareikalauta 0.05 | Klaida rodoma iš karto, mygtukas išjungtas |

### 1. Rezervacijos atšaukimas (Nuomininkas)

Kol savininkas nepatvirtino perdavimo, nuomininkas gali atšaukti rezervaciją.

![Atšaukimas MetaMask lange](img/22-atsaukimas-metamask.png)

Būsena **Cancelled** – proceso juostoje antras etapas pažymėtas „Atšaukta“, nuomininkui priklauso visa sumokėta suma (0.06 nuoma + 0.1 užstatas).

![Atšaukta – nuomininko vaizdas](img/23-atsaukta-nuomininkas.png)

![Lėšos atsiimtos](img/24-atsaukta-lesos-atsiimtos.png)

### 2. Neleistinas veiksmas – sutartis atmeta

Pažymėjus „Rodyti visų vaidmenų veiksmus“, nuomininkas paspaudžia savininko mygtuką „Patvirtinti perdavimą“.
Sąsaja leidžia bandyti, bet **sutartis atmeta** (`require(msg.sender == owner, "Tik savininkas")`) – būsena nepasikeičia.
Tai parodo, kad mygtukų slėpimas sąsajoje yra tik patogumas, o teisės tikrinamos sutartyje.

![Neleistinas veiksmas](img/25-neleistinas-veiksmas.png)

### 3. Transakcija atmesta piniginėje

Savininkas MetaMask lange paspaudė **Cancel** – sąsaja parodo suprantamą žinutę, duomenys nepasikeitė.

![Atmesta piniginėje](img/26-atmesta-pinigineje.png)

### 4. Netinkama įvestis (Arbitras)

Arbitras negali skirti daugiau nei savininkas pareikalavo – klaida rodoma rašant, mygtukas „Išspręsti ginčą“ neaktyvus.
(Tą pačią taisyklę tikrina ir sutartis: `require(_damageToOwner <= claimedDamage)`.)

![Arbitro įvesties klaida](img/27-arbitro-ivesties-klaida.png)

## D. Telefono vaizdas

Sąsaja prisitaiko prie siauro ekrano: būsenų juosta persiskirsto į dvi eilutes, mygtukai per visą plotį,
duomenys išdėstomi vienas po kito.

![Telefono vaizdas](img/28-telefono-vaizdas.png)
