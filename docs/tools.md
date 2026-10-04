# Tool reference

All dates are ISO 8601 timestamps with an offset. Every tool is read-only, rejects unknown input fields, and reads only the user identified by the bearer token. `timezone` accepts an IANA timezone or UTC offset and defaults to `UTC`; pass the user's timezone. Daily and hourly results always cover whole local days and hours, so a range is widened to the surrounding midnights or full hours.

## Daily summary

`aidlab_get_daily_summary` accepts up to 31 days:

```json
{
  "start_date": "2026-08-01T00:00:00+02:00",
  "end_date": "2026-08-08T00:00:00+02:00",
  "timezone": "Europe/Warsaw"
}
```

Each row has a local `date` (`YYYY-MM-DD`) and the fields that have data:

| Field | Unit |
| --- | --- |
| `steps` | steps |
| `distance_meters` | m |
| `calories_kcal` | kcal |
| `activity_seconds` | recorded workout time; overlapping recordings count once |
| `average_heart_rate_bpm`, `resting_heart_rate_bpm` | bpm |
| `average_hrv_ms` | ms |
| `average_respiration_rate` | breaths/min |
| `average_spo2_percent` | % |
| `average_skin_temperature_celsius` | °C |
| `average_stress_index` | Baevsky stress index |
| `weight_kg` | kg |
| `sleep_seconds`, `sleep_start`, `sleep_end` | main sleep episode that ended that day; awake time is excluded and stages from several sources count once |

Missing values are omitted, not reported as zero. `is_partial: true` means a bounded scan stopped before the whole range; request a shorter range.

## Measurements

`aidlab_list_measurements` returns one metric:

```json
{
  "metric": "heart_rate",
  "resolution": "hour",
  "start_date": "2026-08-01T00:00:00+02:00",
  "end_date": "2026-08-02T00:00:00+02:00",
  "timezone": "Europe/Warsaw",
  "limit": 100
}
```

| Metric | Unit | Hourly and daily value |
| --- | --- | --- |
| `steps` | steps | sum |
| `calories` | kcal | sum |
| `distance` | m | sum |
| `heart_rate`, `resting_heart_rate` | bpm | average |
| `hrv` | ms | average |
| `respiration_rate` | breaths/min | average |
| `spo2` | % | average |
| `skin_temperature` | °C | average |
| `stress` | Baevsky stress index; about 50–150 at rest | average |
| `weight` | kg | average |
| `vo2max` | ml/kg/min | average |

`resolution` is `raw`, `hour`, or `day` (default). Raw and hourly ranges accept up to 31 days, daily up to 366 days. `limit` is 1–200 (default 100).

Results contain `metric`, `unit`, `resolution`, and newest-first `data` of `{ "date", "value" }`. Raw dates are UTC timestamps, hourly dates carry the local offset, and daily dates are local `YYYY-MM-DD`. When `has_more` is true, repeat the request with `end_date` set to `next`.

The 1.0 tools `aidlab_list_steps`, `aidlab_list_heart_rate`, and `aidlab_list_hrv` still answer as `aidlab_list_measurements` with `resolution: "raw"`.

## Sleep and activities

`aidlab_list_sleep` and `aidlab_list_activities` accept `start_date`, `end_date`, and `limit` (up to 31 days). Results contain `start_date`, `end_date`, normalized `type`, and `duration_seconds`, with the same `has_more`/`next` paging.

Sleep types include `light`, `deep`, `rem`, `asleep` (no stage recorded), and `awake`; activity types depend on the recorded workout. The server omits internal event IDs, user IDs, and source metadata.

## Profile

`aidlab_get_profile` has no input and requires `profile:read`. It returns only language and timezone; identity, contact, billing, birth-date, and clinical fields are excluded.
