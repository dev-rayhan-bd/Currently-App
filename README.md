# Currently – Backend API

Currently is a study-planning and focus app for students. It breaks large assignments into short, manageable focus sessions, and gives teachers and parents a view of how each student is progressing.

This repository contains the REST API behind the mobile app and the admin dashboard.

## Why Currently?

Students often know *what* is due but not *how to start*. A big project with a distant deadline is easy to postpone. Currently turns it into small steps:

- A **Wave** is a full assignment or project, with a subject and a due date.
- A **Ripple** is one short focus session that moves a Wave forward. Ripples can also stand alone as quick tasks.

Finish the Ripples one at a time, and the Wave gets done.

## Features

### Students
- Create Waves with image or PDF attachments
- Split a Wave into Ripples manually, or get an AI-suggested study plan to review and confirm
- Import assignments from Google Classroom
- Start, pause, resume and complete focus sessions
- See today's sessions, saved-for-later sessions, streaks, focus time and progress by subject
- Share a temporary 6-digit code to connect a parent

### Teachers
- See classes, assignments and student progress on one dashboard
- Find students who are behind or at risk
- Send reminders to selected students or a whole class
- Export class reports to Excel

### Parents
- Link one or more children using the child's code
- See each child's daily activity, upcoming deadlines and overdue work
- View progress reports by subject and week

### Admins
- Approve new accounts, and block or delete users
- View platform activity, usage graphs and content
- Manage FAQs, terms, privacy policy and about pages
- Review user feedback

### Platform
- Email sign-up with OTP verification, and Google sign-in
- JWT authentication with role-based access
- Push notifications and an in-app notification list
- Rate limiting and secure HTTP headers

## Tech Stack

| Area | Technology |
| --- | --- |
| Runtime and language | Node.js, TypeScript |
| Framework | Express 4 |
| Database | MongoDB with Mongoose |
| Validation | Zod |
| Authentication | JWT, bcrypt, Google OAuth 2.0 |
| Integrations | Google Classroom, OpenAI, Firebase Cloud Messaging, Cloudinary, Nodemailer (Gmail) |
| Reports and jobs | ExcelJS, node-cron |

## Getting Started

### Prerequisites
- Node.js 20.19 or later, and Yarn
- A MongoDB database
- A Firebase project
- Google Cloud OAuth credentials with the Classroom API enabled
- Cloudinary, Gmail (app password) and OpenAI credentials

### Installation

```bash
git clone https://github.com/dev-rayhan-bd/Currently-App.git
cd Currently-App
yarn install
```

Create a `.env` file in the project root:

```env
NODE_ENV=development
PORT=5000
SERVER_URL=
FRONTEND_URL=
DATABASE_URL=

BCRYPT_SALT_ROUNDS=12
JWT_ACCESS_SECRET=
JWT_ACCESS_EXPIRES_IN=1d
JWT_REFRESH_SECRET=
JWT_REFRESH_EXPIRES_IN=30d

# Created automatically on first start
SUPER_ADMIN_EMAIL=
SUPER_ADMIN_PASSWORD=
SUPER_ADMIN_FIRST_NAME=
SUPER_ADMIN_LAST_NAME=

SMTP_FROM=
SMTP_USER=
APP_PASSWARD=
CONTACT_RECEIVER_EMAIL=

GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=

CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEYS=
CLOUDINARY_SECRET_KEYS=

OPENAI_API_KEY=
```

The variable names must match exactly, including `APP_PASSWARD`.

Then save your Firebase service account key as `firebase-admin-config.json` in the project root. The server will not start without it. Never commit this file or `.env`.

### Run

```bash
yarn dev              # development, with auto-restart
npx tsc --noEmit      # check types
yarn build            # compile to dist/
node dist/server.js   # run the compiled build
```

## API Overview

All endpoints start with `/api/v1`. Protected endpoints need an `Authorization: Bearer <access-token>` header.

| Path | Purpose |
| --- | --- |
| `/auth` | Registration, OTP, login, passwords, tokens |
| `/user` | Profiles, account management, parent–child linking |
| `/waves` | Waves, manual setup and AI plans |
| `/ripples` | Focus sessions and progress analytics |
| `/integrations` | Google sign-in and Classroom connection |
| `/dashboard` | Student home summary |
| `/teachers` | Classes, students, reminders, reports |
| `/admin` | Statistics, approvals, moderation |
| `/notification` | Notification list and read status |
| `/feedback`, `/contact` | Feedback and contact messages |
| `/faq`, `/about`, `/terms`, `/privacy` | App content |

## Project Structure

```text
src/
├── server.ts          # Database connection, admin seed, cron, startup
├── app.ts             # Express middleware and routing
└── app/
    ├── modules/       # Features: routes → controller → service → model
    ├── middleware/    # Authentication, validation, uploads, errors
    ├── builder/       # Search, filter, sort and pagination
    ├── utils/         # Email, notifications, AI, Cloudinary
    ├── config/        # Environment variables
    └── routes/        # Module registration
```

## Challenges and Solutions

**Turning Classroom assignments into useful study tasks**
Google Classroom provides assignments, not study plans. Work due in more than three days becomes a Wave, while more urgent work becomes a single Ripple. Google's assignment ID is stored to prevent duplicates when a student syncs again.

**Getting usable plans from AI**
AI responses can include past dates or unpredictable formats. The prompt supplies today's date and the deadline, limits sessions to that range, and requests JSON. Students review the suggestions before anything is saved.

**Dates and "today"**
Deadlines, streaks and daily summaries all depend on where a day begins and ends. Several date bugs had to be fixed, including AI plans that suggested the wrong days.

**OTP codes that never matched**
OTPs are hashed when a user document is saved, but direct database updates skip that step. Resent codes were therefore stored unhashed and always failed. Saving through the document fixed it.

**Keeping progress accurate**
Wave progress depends on many Ripples being created, completed and deleted. Counters keep lists fast, and opening a Wave recounts its Ripples to correct any drift.

**Protecting student data**
Four audiences use the same data. Role checks protect each route, and parents can open a child's dashboard or report only after linking with a code that expires in 10 minutes.

## Known Limitations

- The scheduled Classroom job does not import new assignments yet; importing happens at Google sign-in.
- Some dashboard and report figures are still placeholders.
- There is no automated test suite yet.

## License

MIT
