NOVA-API — connexion Supabase

Fichiers à placer à la racine du dépôt Camille-kyo30/Nova-API :
- remplacer index.html
- remplacer index.js
- ajouter account.js

Aucune nouvelle dépendance npm n'est nécessaire. Le site charge supabase-js depuis jsDelivr.

Variables Vercel indispensables (Production, Preview et Development si nécessaire) :
1. SUPABASE_SERVICE_ROLE_KEY = clé secrète service_role du projet Supabase.
2. SUPABASE_URL = https://ophnnrtnsrgtkmvxjfcj.supabase.co

Ne mets JAMAIS SUPABASE_SERVICE_ROLE_KEY dans index.html, GitHub ou une variable NEXT_PUBLIC.
La clé secrète doit rester uniquement dans les variables d'environnement Vercel côté serveur.

La clé de chiffrement des clés API enregistrées est dérivée de SUPABASE_SERVICE_ROLE_KEY.
Si cette clé Supabase est remplacée, les secrets précédemment enregistrés ne pourront plus être déchiffrés : il faudra migrer les secrets avant toute rotation.

Dans Supabase :
- Authentication > URL Configuration : ajouter l'URL de production du site dans Site URL / Redirect URLs.
- Authentication > Providers > Email : activer Email si tu veux les comptes par e-mail.
- Vérifier que la confirmation d'e-mail correspond au parcours choisi.

Important :
- Les visiteurs peuvent voir le catalogue public.
- Les comptes peuvent enregistrer leurs propres API.
- Les clés sont chiffrées côté serveur AES-256-GCM et conservées dans user_api_secrets.
- La table user_api_secrets n'est pas accessible aux rôles anon/authenticated.
- Les tests d'API passent par le serveur, avec contrôle HTTPS et blocage des adresses locales.
- La fonctionnalité n'est pas prête en production tant que SUPABASE_SERVICE_ROLE_KEY n'est pas configurée dans Vercel et que le déploiement n'a pas été vérifié.
