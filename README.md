# 마늘저스 🧄

친구들의 주간 기상 미션을 레이스로 보여주는 앱이에요. 기상 체크, 연속 성공 불꽃, 랭킹, 우체통, 벌금 정산을 담았어요. 모바일과 데스크톱 화면을 지원해요.

이 저장소의 참여자 이름과 잔액은 예시 데이터예요.

## 빌드와 실행 환경

Node.js 24에서 다음 명령을 실행해요.

```sh
node scripts/build.mjs
```

빌드 결과는 `dist/server/index.js`에 생성돼요. Cloudflare Worker를 배포하려면 `DB` D1 데이터베이스 바인딩을 만들고, `drizzle/`의 마이그레이션을 순서대로 적용한 뒤 `ADMIN_PASSWORD`를 환경 시크릿으로 설정해요. ChatGPT Sites에 배포할 때는 `.openai/hosting.json`에 자신의 `project_id`를 추가해요.
