English · [Tiếng Việt](README.vi.md) · [AGPL-3.0-only](LICENSE)

# EduPilot

EduPilot is a self-hosted platform for teaching university courses in Vietnamese. Students can ask questions, submit work and see how their final grades were calculated. Instructors and teaching assistants manage those activities from one course roster.

[Watch the project demo](frontend/public/landing/gioi-thieu-v1.mp4) · [Explore the API](backend-go/api/openapi.yaml)

![Instructor dashboard showing tasks for today in order of urgency](docs/assets/readme/giang-vien-hom-nay.webp)

## How a course works

- **Questions and answers.** Students can ask privately or start a class discussion. The assistant searches course materials and links answers to source passages. Students can ask an instructor to review an answer.
- **Assignments.** The assistant drafts feedback against a rubric and quotes evidence from the submission. Instructors review the draft and decide what to publish. Students can request a review of their grade.
- **Exams and practice.** Students take timed quizzes and submit C or C++ programs. An isolated sandbox runs student code.
- **Attendance and grades.** Instructors can record attendance with QR codes. They confirm the grading formula, and the gradebook calculates each result using decimal arithmetic rather than a language model.

## Run the local demo

Install Docker with Compose, Node.js 24 and pnpm 12. From the repository root, run:

```sh
pnpm install --frozen-lockfile
SEED_ON_EMPTY_DB=true COMPOSE_PROFILES=ingest pnpm dev
```

The first run builds the containers and loads sample courses into an empty database. The `ingest` profile starts Docling to process course documents. The default demo uses a simulated AI provider, so you do not need an API key.

Open [https://localhost](https://localhost). Your browser may warn you about the local development certificate. Sign in as `teacher@edupilot.local` or `sv.kha@edupilot.local` with the `SEED_DEFAULT_PASSWORD` from `.env.local`. Use these accounts only for local development.

Run `pnpm dev:status` to check the services. Run `pnpm dev:down` to stop them and keep the data.

## Explore the code

The [Next.js frontend](frontend/) connects to a [Go gateway](backend-go/cmd/gateway/) over HTTP and server-sent events. A [Go worker](backend-go/cmd/worker/) handles document processing and grading jobs through Redis Streams. PostgreSQL and pgvector support keyword and vector search. Files live in S3-compatible storage.

See the [development guide](docs/DEVELOPMENT.md) and [architecture notes](docs/ARCHITECTURE.md) for setup options and design decisions. Both are in Vietnamese.

## License

EduPilot's original source code is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).

This license does not cover third-party course materials, including the PDFs in `seed/documents/`. Their respective owners retain the rights to those materials. Third-party libraries and components remain under their own licenses.
