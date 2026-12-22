# AGENTS.md — Nantang

## Project
Nantang is a human-vs-AI turn-based game platform. Chess first, multi-game by design.
Web board + MCP server (Streamable HTTP, 7 tools) + Elo for user and model +
Stockfish post-game report. MVP internal target: 8 Jan 2027.

## Stack
TypeScript modular monolith. Fastify, React + Vite, PostgreSQL, Drizzle,
WebSocket, official MCP TypeScript SDK, Zod, chess.js, Stockfish via UCI
(separate worker), Caddy. pnpm workspace. Node 22.

## Rules
- One ticket per branch, one PR per ticket. main must always build.
- Commit pnpm-lock.yaml. Never commit .env, dumps, sensitive logs, build output.
- No force-push to main.
- Server is authoritative: validate every move server-side. Seat token
  authorization, revision check, request_id idempotency on every move.
- MCP tools are exactly: create_match, join_match, get_board,
  list_legal_moves, make_move, wait_for_turn (max 20s), resign.
- Move format: UCI primary, SAN for display.
- Never use Stockfish to assist a player during an active match.
- Secrets never in repo, logs, URLs, or tool arguments.
- Tests must actually run. Report commands run and their results.
- Done = code on disk + tests run + typecheck/lint pass + diff reviewable.

## Environments
- InstaBox: build, integration test, staging, Stockfish worker.
- Azure for Students: MVP deployment (1 GiB RAM VM, PostgreSQL separate).
- Temporary domain: ventura.web.id subdomains. Final: nantang.my.id.
