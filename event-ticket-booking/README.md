# Event Ticket Booking System

A full-stack single-page application for discovering events, booking tickets, and managing reservations. Built for the Incubyte TDD Kata: Event Ticket Booking System.

## Tech stack

- **Frontend:** React 18, Vite, HTML5, CSS3, Tailwind CSS, Lucide icons
- **Backend:** Node.js, Express REST API
- **Database:** SQLite via `better-sqlite3` (persistent local database; not in-memory)
- **Authentication:** bcrypt password hashing and JWT bearer tokens
- **Validation & tests:** Zod, Vitest, Supertest

## Features

- User registration and login; passwords are hashed and API routes use JWT authentication.
- Admin-only event creation, update and deletion endpoints, plus adding seats.
- Browse upcoming events and search by name, venue, category, date range and ticket-price range.
- Book one or more tickets; booking and seat decrement happen in one SQLite transaction.
- My Bookings view; users can cancel only their own booking before the event starts.
- Cancellation is one-time only, marks the booking cancelled and returns seats.
- Unique event codes, input validation, sold-out/started-event booking prevention, and clear API errors.
- Responsive React interface with login/register, event discovery, ticket quantity selector, booking history and admin event tools.

## Requirements

- Node.js 20 or newer and npm 10 or newer.
- Git.

## Run locally

1. Clone the repository and install dependencies from the root:

   ```bash
   git clone <your-public-repository-url>
   cd event-ticket-booking
   npm install
   ```

2. Create the backend environment file:

   ```bash
   cp .env.example backend/.env
   ```

   Set a long, random `JWT_SECRET` and change the admin password before use. `DATABASE_FILE` defaults to `./data/events.sqlite` and is persistent. On Windows PowerShell, use `Copy-Item .env.example backend/.env`.

3. Create the initial admin account (run from the backend directory so `.env` is loaded):

   ```bash
   cd backend
   npm run seed:admin
   cd ..
   ```

4. Start frontend and backend from the project root:

   ```bash
   npm run dev
   ```

   - Frontend: http://localhost:5173
   - Backend: http://localhost:4000
   - Health check: http://localhost:4000/api/health

5. Register a normal user from the UI. Sign in with the configured admin email and password to access the Admin tab.

> The `.env` file must remain private and must never be committed. The sample values are for local development only.

## Backend API

All event and booking routes require `Authorization: Bearer <JWT>` unless stated otherwise.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Register a user |
| POST | `/api/auth/login` | Public | Log in and receive JWT |
| GET | `/api/events` | Authenticated | List upcoming events |
| GET | `/api/events/search` | Authenticated | Search/filter upcoming events |
| POST | `/api/events` | Admin | Create event |
| PUT | `/api/events/:id` | Admin | Update event |
| DELETE | `/api/events/:id` | Admin | Delete event (blocked while confirmed bookings exist) |
| POST | `/api/events/:id/book` | Authenticated | Book tickets; body: `{ "tickets": 2 }` |
| POST | `/api/events/:id/add-seats` | Admin | Add seats; body: `{ "seats": 50 }` |
| GET | `/api/bookings/me` | Authenticated | List current user's bookings |
| POST | `/api/bookings/:id/cancel` | Booking owner | Cancel before event starts |

Search query parameters: `q`, `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice`.

Example event payload:

```json
{
  "event_code": "MUSIC-2027",
  "name": "Indie Music Night",
  "venue": "City Arena",
  "category": "concert",
  "date_time": "2027-06-20T18:30:00+05:30",
  "ticket_price": 799,
  "seats_available": 250
}
```

## Business rules and data integrity

- Event codes have a database UNIQUE constraint. Duplicate codes return HTTP 409.
- Ticket count must be an integer of at least one and cannot exceed current availability.
- Booking rejects events whose date/time has passed.
- The booking record stores user, event, ticket quantity, total price at booking time, timestamp and `confirmed`/`cancelled` status.
- Booking creation checks availability and decrements seats in a single database transaction.
- Only the booking owner can cancel, and only before the event starts. A second cancellation is rejected. The transaction updates booking status and restores the seats together.
- Admin endpoints are protected by role-based authorization.

## Tests

Run from the repository root:

```bash
npm test
npm run test:coverage
```

The backend integration tests cover registration, duplicate email, invalid login, authentication, admin-only event creation, unique event codes, booking, invalid ticket counts, insufficient capacity, booking history, seat restoration, ownership checks, duplicate cancellation, and event search.

After running tests, save the terminal output as `test-report.txt` (or capture it in your assessment evidence). Do not claim a test result until you have run it in your environment.

## Screenshots

Add real screenshots of your running application before submission. Suggested files:

- `screenshots/login.png` — login or registration screen
- `screenshots/events.png` — event discovery and filters
- `screenshots/bookings.png` — My Bookings page
- `screenshots/admin.png` — admin event management

The screenshots directory is intentionally not populated with mock screenshots; capture the actual running application.

## My AI Usage

This assessment was developed with assistance from **ChatGPT (OpenAI)**.

- I used ChatGPT to interpret the supplied assessment requirements and turn them into an implementation checklist.
- I used it to scaffold the Express API, SQLite schema, JWT authentication, validation, transactional booking/cancellation logic, React components, and automated test cases.
- I used it to draft setup documentation and a test checklist.
- I reviewed the generated structure and should personally run the application, execute the test suite, inspect the UI, verify edge cases, and make any necessary corrections before submission.

**Reflection:** AI assistance accelerated the initial project structure and helped identify the main business rules and test scenarios. It does not replace verification. I am responsible for understanding the code, checking database transaction behavior, testing the application locally, securing environment secrets, and being able to explain design decisions during the interview.

## AI conversation history (mandatory assessment requirement)

The assessment requires the complete, unedited export of every AI session used for this assignment in the root `prompts/` directory. ChatGPT conversations must be exported/copied from the product's original export mechanism. Do not submit a summary in place of the original transcript. Redact credentials, personal information and local file paths as allowed by the assessment. This repository includes a placeholder note only; replace it with the original exported conversation file(s) before submission.

## Git workflow and AI co-authorship

Start a **new repository** for this kata. The assessment requires the first commit to be dated after you received the assessment. Commit in small steps (tests first, then implementation, then refactoring). For commits where AI assistance was used, include the co-author trailer in the commit message, with two blank lines before it. Example:

```bash
git add backend/tests
git commit -m "test: add booking and cancellation scenarios" 

# For an AI-assisted commit, include the required trailer:
git commit -m "feat: implement booking transaction\n\nImplemented the booking flow with seat validation and transaction handling.\n\nCo-authored-by: ChatGPT <AI@users.noreply.github.com>"
```

Use your actual tool name and the correct co-author identity accepted by the platform. Do not fabricate earlier commit dates or claim a TDD history that did not happen. If you are building the project now, make test-first commits from this point forward.

## Submission checklist

- [ ] Create a fresh public GitHub repository (or create and verify a Git bundle).
- [ ] Commit the work with descriptive messages and AI co-author trailers where applicable.
- [ ] Run tests and include the actual test report.
- [ ] Run frontend production build successfully.
- [ ] Capture screenshots from the running app.
- [ ] Replace the `prompts/` placeholder with the full, unedited AI chat export(s) for every session.
- [ ] Verify `.env`, database files, passwords and tokens are not committed.
- [ ] Confirm README setup steps on a clean machine.

## Limitations / next validation

The provided UI supports event creation and adding seats from the Admin tab. The admin screen includes event creation, prompt-based editing, adding seats, and deletion. Verify all functionality locally before submission and be prepared to explain the code.
