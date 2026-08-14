# Tool reference

All dates are ISO 8601 timestamps with an offset. Every tool is read-only, rejects unknown input fields, and reads only the user identified by the bearer token.

## Raw measurements

`aidlab_list_steps`, `aidlab_list_heart_rate`, and `aidlab_list_hrv` accept:

```json
{
  "start_date": "2026-08-01T00:00:00Z",
  "end_date": "2026-08-08T00:00:00Z",
  "limit": 100
}
```

The maximum range is 31 days and `limit` is 1–200. Results contain `{ "date", "value" }`; heart rate uses BPM and HRV uses milliseconds. When `has_more` is true, repeat the request with `end_date` set to `next`.

## Sleep and activities

`aidlab_list_sleep` and `aidlab_list_activities` use the same input. Results contain `start_date`, `end_date`, normalized `type`, and `duration_seconds`.

Sleep types can include `light`, `deep`, and `rem`; activity types depend on the recorded workout. The server omits internal event IDs, user IDs, and source metadata.

## Daily summary

`aidlab_get_daily_summary` accepts:

```json
{
  "start_date": "2026-08-01T00:00:00Z",
  "end_date": "2026-08-08T00:00:00Z",
  "timezone": "Europe/Warsaw"
}
```

`timezone` defaults to `UTC` and accepts an IANA timezone or UTC offset. Each row can contain `steps`, `average_heart_rate_bpm`, `average_hrv_ms`, `sleep_seconds`, and `activity_seconds`.

Missing values are omitted rather than reported as zero. `is_partial: true` means at least one underlying aggregate could not scan all available measurements.

## Profile

`aidlab_get_profile` has no input and requires `profile:read`. It returns only language and timezone; identity, contact, billing, birth-date, and clinical fields are excluded.
