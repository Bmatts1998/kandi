# Find My Crew: seeing friends inside a venue (research + prototype)

Status: **prototype only, not shipping.** It is on only when FIND_MY_CREW_V2 is on and the
device has `localStorage["cm-zones"] = "1"`. Researched Dec 3, 2026.

## (a) Where floor plans could come from

| Source | What exists for our venues | License / use |
|---|---|---|
| OpenStreetMap indoor (`indoor=*`, `level`, `room`) | **None** at Saltair, The Complex, Fairpark, Delta Center, Maverik Center, Soundwell, Sky SLC or America First Field (checked Dec 3 via Overpass and the OSM API). OSM has only building outlines: Saltair (way 33411930), Delta Center (`building=stadium`), Maverik Center, The Complex, Soundwell. | ODbL: free with "© OpenStreetMap contributors" credit. |
| Venue / ticketing seating charts and site maps | Arenas (Delta Center, Maverik Center, America First Field) publish seating charts. Clubs and Saltair mostly don't. | Copyrighted by the venue or ticketing company. **Don't use them in the app** without written permission. Using them only as a private reference for our own rough zones is a grey area; ask the venue. |
| Apple Indoor Maps (IMDF) | Nothing public for these venues. Apple Maps shows indoor maps for airports only, and those floor plans aren't available to other developers through MapKit. | Free, but **only the venue owner/operator** can enroll and upload (Apple Business Register). |
| Mappedin / similar platforms | Would have to be made per venue. | Free tier for public maps; Pro is about $200 per feature per month (G2/Capterra); venue plans priced per square foot. |
| **Our own simple zone maps** | Hand-drawn zones (Main stage, Side stage, Bar, Dance floor, Entry, Restrooms, Merch, Outside) on top of the OSM building outline. | Ours; credit OSM for the outline. Label as "rough zones, not the official map". |

## (b) How accurate location is indoors

- Phone GPS indoors is poor. A 2026 study (IEEE DySPAN) found a median error of about 10 m in a small indoor space and **29-48 m in a large hotel-casino**. Saltair's hall is about 40 x 65 m, so GPS can't tell the stage from the bar. Our test friend's exact GPS point lands outside the building.
- Wi-Fi/cell help a little but are still tens of meters off. Crowds of 1,000+ phones make it worse.
- **Zone tap** ("I'm at the main stage") is correct whenever the person updates it, costs nothing, works anywhere, and is privacy-friendly. Downside: it's manual and goes stale.
- Indoor positioning options:
  - **Apple indoor positioning**: free, uses the venue's existing 2.4 GHz Wi-Fi after an RF survey with Apple's Indoor Survey app. Needs the venue to enroll and create IMDF. iOS only.
  - **BLE beacons**: about EUR 6-30 / $20-50 each, roughly one per 40 m² (Saltair would need about 50-70). In a crowd: about 3-6 m (5.7 m at the 95th percentile in a crowded fair study). Plus setup, batteries, permission from the venue, and Bluetooth permission prompts in our app. Platforms with software run about $500-5,000 a month.
  - UWB / acoustic: sub-meter, but dedicated hardware and per-device support make it unrealistic for us.

## (c) Privacy fit

- Zones fit the approved policy: crew at the same show only, venue area by default.
- A zone is something the person chooses to tell their crew. It's stored as their crew note ("📍 Bar"), which the crew can already see today, so there's no new data type or new audience.
- Venue-area friends who didn't tap a zone stay in "Somewhere inside"; we never guess a zone for them.
- Only friends who allow exact location are placed from GPS, and only inside a drawn zone. Otherwise they show as "Near the venue".
- The privacy text would need one line: "If you tap a zone, your crew at that show sees it."

## Prototype

`public/venue-zones.js` (Saltair only) plus the "Inside the venue" button on the venue card in the Map tab.
Screenshots: `/workspace/find-my-crew-shots/26-venue-zones-saltair.png`, `27-venue-zones-tapped-zone-and-card.png`.
