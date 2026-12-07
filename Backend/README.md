# TICKORA Backend

This backend stores user accounts in SQLite. No external database server is required.

## Run it

From the `Backend` folder:

```powershell
npm start
```

The API runs on `http://localhost:3001` and creates the database at:

```text
Backend/data/tickora.sqlite
```

## Endpoints

- `GET /api/health`
- `POST /api/auth/register` with `{ "name", "email", "password" }`
- `POST /api/auth/login` with `{ "email", "password" }`
- `GET /api/auth/me` with `Authorization: Bearer <token>`

Passwords are stored as scrypt hashes, never as plain text. The SQLite file is ignored by Git.
