# bengaluru-metro-data

The public dataset behind **Bengaluru Metro Guide**, an independent, unofficial guide to Bengaluru's
metro (not affiliated with BMRCL). The app ships with a copy of this data and checks here about twice
a day for a newer one.

| File | What |
| --- | --- |
| `manifest.json` | Data version, and the SHA-256 and size of each file. The app downloads only a newer version whose checksums match and which passes the app's own checks. |
| `metro.json` | Lines, stations (English and Kannada names, positions), fares, timetables, sources and open issues |
| `updates.json` | Service and ticket news shown in the app, each with its source |
| `app_update.json` | Which app versions are current, for the in-app update prompt |

Don't edit these by hand. They're built and published from the app's repository
(`apps/bengaluru/tool/build_dataset.py`, then `tool/publish_data.py`).

## Sources and licence

`metro.json` is derived from the [unofficial BMRCL GTFS feed](https://github.com/Vonter/bmrcl-gtfs),
which is built from BMRCL's published timetables and from OpenStreetMap data
(© OpenStreetMap contributors). That feed is under the Open Database License, so this dataset is too:
see `LICENSE`. Every other fact in it names its own source in `sources`.

Found a mistake? Open an issue here, or use "Report a mistake" in the app.
