# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

NestJS 12 API boilerplate: TypeORM/Postgres, Redis, CASL, JWT and social auth. Requires Node 26.10.0 (`.nvmrc`) and pnpm 10.4.0.

## Commands

```bash
cp .env.example .env
docker compose up -d database redis
pnpm db                      # drop schema, migrate, seed (destructive)
pnpm start:dev               # http://localhost:3000/api, Swagger at /api/v1/docs and /api/v2/docs

pnpm build
pnpm lint                    # Biome (lint + format check); lint:fix to write

pnpm test                    # unit tests: src/**/*.spec.ts
pnpm test src/apis/auth/auth.service.spec.ts   # single file
pnpm test -t "test name"                       # by name
pnpm test:cov

pnpm test:e2e                # builds, then runs test/**/*.e2e-spec.ts; needs Postgres and Redis
pnpm build && pnpm exec vitest run --config vitest.e2e.config.mts test/user.e2e-spec.ts   # single e2e file

pnpm migration:generate --name=Name
pnpm migration:create --name=Name
pnpm migration:run           # also :revert, :show
pnpm seed:run
```

Use the `migration:*` scripts (they use `src/module/database/data-source.ts`), not the older `typeorm:*` ones.

On an empty database, register and social login fail with `Role not found` until seeded.

CI checks `pnpm lint` and `pnpm test` only (no e2e), and a push to `master` then publishes the Docker image. Commits must follow Conventional Commits (commitlint hook), and pre-commit runs Biome through lint-staged.

`.env` and `.env.production` are tracked by git despite `.gitignore`. Keep them out of commits: they can hold real credentials.

## Architecture

`src/apis/` holds feature modules (aggregated by `api.module.ts`), `src/module/` holds infrastructure (config, database, cache, jwt, mail, ability, i18n, ratelimit), and `src/common/` holds shared code. Path aliases: `@/*`, `@apis/*`, `@module/*`.

### Request pipeline

Global guard, interceptors, pipe and filters are registered in `src/app.provider.ts`, not in `main.ts`:

- `ThrottlerGuard` with Redis storage (100 requests per minute; tighten a route with `@Throttle`).
- `ClassSerializerInterceptor`, so `@Exclude()` on an entity property keeps it out of every response.
- `I18nValidationPipe` with `whitelist: true`, so DTO properties without validation decorators are stripped. `src/common/decorator/validation.decorator.ts` has wrappers that attach translated or catalogued messages.
- `FormatResponseInterceptor` (`src/common/interceptors/`) builds the success envelope from `data.data`, `data.messages`, `data.pagination` and `data.links`. Handlers therefore need to return `new SuccessResponse({ data, message })` or an `IPaginationResponse`; a bare entity produces a response with no `data` (the single-record user endpoints currently do this). Using `@Res()` without `passthrough` bypasses the envelope.
- Errors use a different shape (`IResponseError`), produced by `GlobalExceptionFilter`, `TypeOrmFilter` and the i18n validation filter.

`main.ts` adds the `api` prefix and URI versioning (default `v1`). `test/helpers/app.ts` repeats part of that setup for e2e, so bootstrap changes that affect routing or cookies must be mirrored there.

### Logging

Winston, in `src/common/logger/logger.ts`, writing JSON lines to rotated files in `./logs` and to stdout, with the `requestId` from `nestjs-cls`.

- Business events go through the message catalogue: `logger.write*(MsgIds.x)`, with the ID added to both `MsgIds` and `msgInfo`. Framework and error logs use Nest's `new Logger(Context.name)`.
- Objects passed to `writeWithParameter` are logged as is, so pass only non-secret fields.
- The access log is morgan, set up in `main.ts`, which masks `token=` and `code=` query parameters.
- `LoggerMiddleware` logs method, path, status and duration of `/api` requests. Bodies and query strings stay out of it on purpose.

### Services and DI

Services are injected through Symbol tokens that share the interface name (`IUserService`, `IAuthService`, `IJwtService`, `ICacheService`, `IMailService`): `@Inject(IUserService)` with `{ provide: IUserService, useClass: ... }`.

Data access extends `BaseService<T>` (`src/common/base/`), which is used as a repository base class (see `UserRepository`). Entities extend `BaseUuidEntity` (UUID id, timestamps, soft delete). Its `default: new Date()` is frozen into the migration, so `createdAt` on rows of the first schema is a constant date. `FindOptions`, `IPaginationResponse`, `User` and `JwtPayload` are global types declared in `.d.ts` files and need no import.

List endpoints use `nestjs-paginate`: a per-entity `PaginateConfig` (`user.paginate.ts`), `paginateWithErrors()` so unknown filters return 400, and `ApiGetAll(Entity, name, config)` to document the query parameters. Other Swagger decorators are in `base.swagger.ts`; `ApiController` hides a controller from the docs when `SWAGGER_HIDE=true` (unset: hidden in production).

`UserModule` has a single controller and service directly in `src/apis/user/`; the controller serves both versions (`version: ['1', '2']`).

`UserEntity.password` is `select: false` and hashed by an entity hook on every insert or update where it is set:

- Read it only through `getUserWithCredentials`.
- After saving a new password, reload before saving again; a second `save()` of the same instance hashes the hash.

### Auth and authorization

- JWTs are signed with HS256 using `JWT_SECRET`. Access and refresh tokens share it and are told apart by the `tokenType` claim, which each passport strategy checks.
- Access token is sent as a Bearer header, refresh token as the `refresh-token` cookie; refreshing needs only the cookie. `AuthService` keeps whitelist and blacklist entries by `jti` in Redis and mirrors device sessions in the `UserSessionEntity` table; login, refresh, logout, password change and reset must keep both in step. Only the blacklist is checked on access, and rotation does not blacklist the previous access token.
- Password reset: `POST /auth/forgot-password` mails `RESET_PASSWORD_URL?token=`, `POST /auth/reset-password` consumes it. Redis keeps only the token hash (`auth.utils.ts`) for 15 minutes; reset revokes every session. `reset-password.page.ts` serves a stand-in page at `/reset-password` for setups without a frontend.
- `JwtStrategy.validate` sets `request.user` to the loaded entity, then returns the payload, which Passport assigns to `request.user` afterwards.
- Google and Facebook each have a web redirect flow (Passport strategy) and a mobile flow (token verifier class). Both link by provider account, then by email; a soft-deleted account is refused, and its email stays taken. The web callback sets the refresh cookie, then redirects to `*_FRONTEND_REDIRECT` when set, or returns the tokens as JSON. After a redirect the frontend gets its access token from `POST /auth/refresh-token`, sent with credentials.
- Authorization: `@UseGuards(AuthGuard(AuthStrategy.USER_JWT), AbilitiesGuard)` plus `@CheckAbilities({ action, subject })`. Rules are hardcoded in `AbilityFactory` (admin manages all; others get and update only themselves). `AbilitiesGuard.toSubject` turns `params.id` into a `UserEntity`, so a new resource type needs changes there. Rules are per record, not per field: `roleId` is restricted to admins inside `UserController.update`.
- Known defect: changing `roleId` on a user who already has a role returns 200 but is not saved, because the loaded eager `role` wins.

### Configuration and database

- A new env var goes in both the `EnvironmentVariables` class and the `registerAs('app')` object in `src/module/configs/configuration.ts`, plus `config.interface.ts` and `.env.example`. Read it with `configService.getOrThrow<...>('app.x')`. `.env.production` is loaded when `NODE_ENV=production`.
- The app runs pending migrations on startup (`migrationsRun: true`) and never synchronizes.
- `SeedModule` is part of `AppModule`; seeds run on boot only when `AUTO_SEED=true` (e2e sets it and relies on seeded accounts). Seed errors are logged, not thrown.

### i18n

Translations are in `src/module/i18n/trans/{en,vi}/`, selected by the `x-lang` header. `generated/i18n.generated.ts` is regenerated by the running app; do not edit it. The JSON files reach `dist` through `nest-cli.json` assets and an explicit copy in `docker/Dockerfile`.

### Testing

Vitest with globals, compiled by SWC for decorator metadata. E2E tests resolve the `@/` aliases to `dist/src`, so they exercise the last build.

## Tooling notes

- Biome: 2-space indent, single quotes, 120 columns. `noExplicitAny` and `useImportType` are off; keep value imports for injected classes.
- TypeScript runs with `strictNullChecks` and `noImplicitAny` off.
- `.claude/skills` is a symlink to `.agents/skills`; edit skills in `.agents/skills`.
