# Chirpy
 
A REST API for a small microblogging platform, built with TypeScript, Express and PostgreSQL.
 
## Description
 
Chirpy is the back-end of a minimal Twitter-like app. Users create an account, log in, and post short messages called **chirps** (140 characters maximum).
 
**Features**
 
- User accounts with hashed passwords
- Authentication with short-lived **JWT access tokens** (1 hour) and revocable **refresh tokens** (60 days)
- Users can only modify their own account and delete their own chirps
- Chirps can be filtered by author and sorted by date
- Profanity filter: some banned words are replaced with `****`
- **Chirpy Red** premium membership, upgraded through a payment webhook
- Consistent JSON error responses with proper HTTP status codes
- Unit tests, a CI pipeline, and a Docker Compose setup
 
**Tech stack:** TypeScript, Node.js, Express, PostgreSQL, Drizzle ORM, Vitest, Docker, Caddy, GitHub Actions
 
## Motivation
 
I built Chirpy while following Boot.dev's course on HTTP servers in TypeScript.
 
My main goal is **DevOps and cloud engineering**, not back-end development. But DevOps engineers deploy and run back-end servers every day, so I wanted to understand how one works from the inside: routing, authentication, databases, migrations and error handling.
 
Now that the server works, I use Chirpy as my DevOps practice project:
 
- [x] CI pipeline with GitHub Actions: build and tests on every pull request
- [x] Containerized with Docker
- [x] Docker Compose setup: the API, PostgreSQL and a Caddy reverse proxy
- [ ] Deployment on AWS
 
## Quick Start
 
The fastest way to run Chirpy is with Docker. You don't need Node.js or PostgreSQL installed.
 
**Prerequisites:** Git, and Docker with the Compose plugin.
 
**1. Clone the repository**
 
```bash
git clone https://github.com/<your-username>/Chirpy.git
cd Chirpy
```
 
**2. Create a `.env` file with a JWT secret**
 
```bash
echo "JWT_SECRET=$(openssl rand -base64 64 | tr -d '\n')" > .env
```
 
**3. Start everything**
 
```bash
docker compose up --build
```
 
This starts three containers: PostgreSQL, the API and Caddy. Database migrations run automatically when the API starts.
 
**4. Try it**
 
The API is available through Caddy at `http://localhost:8880`:
 
```bash
curl -X POST http://localhost:8880/api/users \
  -H "Content-Type: application/json" \
  -d '{"email": "lane@example.com", "password": "04234"}'
```
 
To stop everything, run `docker compose down`. Add `-v` to also delete the database data.
 
### Running without Docker
 
For development, you can run the server directly. You'll need Node.js (the version in `.nvmrc`; run `nvm use`) and a running PostgreSQL server.
 
1. Create a `.env` file:
 
   ```
   PORT=8080
   PLATFORM=dev
   DB_URL=postgres://USER:PASSWORD@localhost:5432/chirpy?sslmode=disable
   JWT_SECRET=your-long-random-secret
   ```
 
2. Install the dependencies, build, and start the server:
 
   ```bash
   npm ci
   npm run build
   node dist/index.js
   ```
 
The API is then available at `http://localhost:8080`.
 
| Variable | Purpose |
|---|---|
| `PORT` | Port the server listens on |
| `PLATFORM` | Set to `dev` to allow the `/admin/reset` endpoint |
| `DB_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret used to sign and verify access tokens |
 
> **Never commit `.env`.** Anyone with `JWT_SECRET` can create valid tokens for any user.
 
## Usage
 
The examples below use the Docker setup (`localhost:8880`). Without Docker, use `localhost:8080`.
 
**1. Create an account**
 
```bash
curl -X POST http://localhost:8880/api/users \
  -H "Content-Type: application/json" \
  -d '{"email": "lane@example.com", "password": "04234"}'
```
 
**2. Log in**
 
```bash
curl -X POST http://localhost:8880/api/login \
  -H "Content-Type: application/json" \
  -d '{"email": "lane@example.com", "password": "04234"}'
```
 
The response contains a `token` (the access token, valid 1 hour) and a `refreshToken` (valid 60 days).
 
**3. Post a chirp** (replace `YOUR_TOKEN` with the `token` from step 2)
 
```bash
curl -X POST http://localhost:8880/api/chirps \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{"body": "My first chirp!"}'
```
 
**4. List chirps, newest first**
 
```bash
curl "http://localhost:8880/api/chirps?sort=desc"
```
 
**5. Get a new access token when it expires** (replace `YOUR_REFRESH_TOKEN`)
 
```bash
curl -X POST http://localhost:8880/api/refresh \
  -H "Authorization: Bearer YOUR_REFRESH_TOKEN"
```
 
### Endpoints
 
| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/users` | None | Create a user |
| `PUT` | `/api/users` | Access token | Update your own email and password |
| `POST` | `/api/login` | None | Log in and get tokens |
| `POST` | `/api/refresh` | Refresh token | Get a new access token |
| `POST` | `/api/revoke` | Refresh token | Revoke a refresh token (log out) |
| `POST` | `/api/chirps` | Access token | Create a chirp |
| `GET` | `/api/chirps` | None | List chirps. Optional: `?authorId=<id>` and `?sort=asc\|desc` |
| `GET` | `/api/chirps/:chirpId` | None | Get one chirp |
| `DELETE` | `/api/chirps/:chirpId` | Access token | Delete your own chirp |
| `POST` | `/api/polka/webhooks` | None | Receive payment events (Chirpy Red upgrades) |
| `GET` | `/admin/metrics` | None | Show the file server visit count |
| `POST` | `/admin/reset` | None | Reset the database (only when `PLATFORM=dev`) |
 
Tokens are sent in the `Authorization` header as `Bearer <token>`.
 
### Errors
 
Errors are returned as JSON, for example `{"error": "Chirp is too long. Max length is 140"}`:
 
| Status | When |
|---|---|
| `400` | Invalid input (missing field, chirp too long, malformed header) |
| `401` | Missing, invalid or expired token; wrong email or password |
| `403` | Logged in, but not allowed (e.g. deleting someone else's chirp) |
| `404` | The resource doesn't exist |
| `500` | Unexpected server error |
 
## Contributing
 
This is a learning project, but suggestions and fixes are welcome.
 
1. Fork the repository and create a branch:
 
   ```bash
   git checkout -b my-change
   ```
 
2. Make your changes and run the tests:
 
   ```bash
   npm test
   ```
 
3. If you changed the database schema (`src/db/schema.ts`), generate a migration and commit it with your changes:
 
   ```bash
   npx drizzle-kit generate
   ```
 
4. Push your branch and open a pull request to `main`. The CI pipeline builds the project and runs the tests automatically.
 
Found a bug or have an idea? Feel free to open an issue.
