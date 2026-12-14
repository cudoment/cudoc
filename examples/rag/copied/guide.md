# Guide

Before you start, know the limits.

## Limits

Each key may send sixty requests a minute.

### Retry

Wait until the minute ends, then send the request again.

```sh
curl --retry 3 https://api.example.com/v1/items
```

## First request (#first-request)

Send one request and read the JSON it returns.
