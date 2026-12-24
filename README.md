# Lampyres

Jeu d'arène original en 3D, de 2 à 6 amis, chacun sur son téléphone. Aucune étape de build.

- En local : `python3 -m http.server 8000`, puis sur chaque téléphone du même Wi-Fi : http://ADRESSE-IP-DU-PC:8000
  (la caméra exige https : elle ne marche pas par cette adresse, seulement une fois en ligne)
- Sur Vercel : importer le dossier (Framework Preset « Other », pas de commande de build).

Les téléphones se trouvent grâce au serveur public de PeerJS (Internet nécessaire), puis communiquent directement.
L'hôte arbitre : il doit garder la page ouverte. Bibliothèques : Three.js r128 et PeerJS 1.5.4 (licence MIT).

Mode caméra : contre des bots, ou duel à deux. La détection de personnes tourne sur le téléphone
(MediaPipe Tasks Vision 0.10.14 et modèle EfficientDet-Lite0, licence Apache 2.0, dossier `vision`). Aucune image n'est envoyée.

Terrain d'entraînement : tir libre sur cibles fixes (10 à 50 m), mobiles et surprises, avec précision par arme.
Avec le terrain « Avec la caméra », les cibles de l'entraînement flottent dans la pièce et se visent en tournant le téléphone.

Grenade « graine de lumière » : maintenir pour voir la trajectoire, relâcher pour lancer ; 2 par vie, une recharge toutes les 11 s.

Chargeurs : pistolet 12, rafale 30, sniper 5. Recharge manuelle (bouton ou R) ou automatique à vide, réserves illimitées.
