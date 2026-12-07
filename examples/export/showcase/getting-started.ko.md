---
title: 시작하기
lang: ko
---

# 시작하기 (#getting-started)

키를 발급받고 요청을 한 번 보내면 첫 응답을 확인할 수 있습니다. 모든 호출은
헤더에 키를 담은 HTTPS 요청이며, 설치할 SDK는 없습니다.

## 키 발급 (#key)

키는 프로젝트마다 발급되며, 프로젝트가 읽을 수 있는 관측소 범위를 가집니다.

| 종류   | 접두사      | 용도                                                        |
| ------ | ----------- | ----------------------------------------------------------- |
| 운영   | `nlk_live_` | 실제 관측소를 읽고 프로젝트 요금제의 사용량에 포함됩니다.   |
| 테스트 | `nlk_test_` | 가상 관측소 `TEST-01`만 읽으며 사용량 제한을 받지 않습니다. |

> [!IMPORTANT] 키를 브라우저에 두지 마세요
> 키는 프로젝트의 모든 권한을 가집니다. 자체 백엔드에서 Northlight를 호출하고
> 결과만 전달하세요.

## 요청 보내기 (#request)

`Authorization` 헤더에 키를 담고 관측소 코드로 요청합니다. 같은 요청을
`curl`, Node.js, Python 탭으로 보여 주며, 강조한 줄은 오류를 처리하는 부분입니다.

```sh tab="curl" group=lang
curl -H "Authorization: Bearer $NORTHLIGHT_KEY" \
  "https://api.northlight.example/v1/weather/current?station=OSL-01"
```

```js tab="Node.js" title="current.js" {6}
const response = await fetch(
  "https://(=api.host)/v1/weather/current?station=OSL-01",
  { headers: { Authorization: `Bearer ${process.env.NORTHLIGHT_KEY}` } },
)
const body = await response.json()
if (!response.ok) throw new Error(`${body.error.code}: ${body.error.message}`)
console.log(`${body.station}: ${body.temperature} °${body.units.temperature}`)
```

```python tab="Python" title="current.py" {11-12}
import os
import requests

response = requests.get(
    "https://(=api.host)/v1/weather/current",
    params={"station": "OSL-01"},
    headers={"Authorization": f"Bearer {os.environ['NORTHLIGHT_KEY']}"},
    timeout=5,
)
body = response.json()
if not response.ok:
    raise RuntimeError(f"{body['error']['code']}: {body['error']['message']}")
print(body["station"], body["temperature"], body["units"]["temperature"])
```

응답 필드와 오류 코드는 영어 [레퍼런스](reference/endpoints.md)에 있습니다.
