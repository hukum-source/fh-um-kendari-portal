# Profile photos

- Account, lecturer and linked tendik photos synchronize through photo-only database triggers; never synchronize publication or review fields. Why: one photo per account without bypassing review.
- Shared ProfilePhoto renders private lecturer uploads through authenticated downloads; public directories expose them only through publication-checked photo routes. Why: synchronization must not make drafts public.
