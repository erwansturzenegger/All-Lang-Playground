[English](SECURITY.md) | **Français**

# Politique de sécurité

## Modèle de menace

allLang Playground est un **IDE personnel, mono-utilisateur**. Par conception :

- le conteneur core monte le **socket Docker** de l'hôte, ce qui équivaut à un accès root sur la machine ;
- tout utilisateur authentifié peut exécuter du code arbitraire.

Ce n'est **pas** un bac à sable multi-tenant. Ne donnez l'accès qu'à des personnes à qui vous confieriez un accès root à l'hôte.

## Recommandations de déploiement

- Un mot de passe fort dans `PG_PASSWORD` : le core refuse de démarrer avec moins de 8 caractères ou avec `change-me`.
- Un `PG_SECRET` fixe et aléatoire (`openssl rand -hex 32`).
- Toujours derrière un reverse proxy HTTPS (`deploy/`).
- Le port 7000 lié à `127.0.0.1` seulement (c'est la valeur par défaut).
- Idéalement une machine ou une VM dédiée.

## Signaler une vulnérabilité

Ne publiez **pas** d'issue publique. Utilisez la fonction **« Report a vulnerability »** (GitHub Security Advisories) de l'onglet *Security* du dépôt. Indiquez la version ou le commit, les étapes de reproduction et l'impact.

Sont en périmètre : contournement de l'authentification, sortie du workspace (path traversal), accès au proxy de ports sans être authentifié, CSRF/XSS dans l'UI, fixation ou falsification de session.

Est hors périmètre : un utilisateur **authentifié** qui exécute du code ou contrôle Docker. C'est la fonction même de l'outil.
