# Reference

The service answers every request with JSON.

## Limits (#limits)

Each key may send sixty requests a minute.

### Retry (#retry)

Wait until the minute ends, then send the request again.

```sh
curl --retry 3 https://api.example.com/v1/items
```

## Errors

A failed request returns a status code and a message.
