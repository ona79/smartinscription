from __future__ import annotations

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

CONFIDENCE_THRESHOLD = 0.20

FAQ_ENTRIES: list[dict[str, str]] = [
    {
        "theme": "inscription",
        "topic": "Inscription universitaire",
        "keywords": "compte creer sinscrire demarrer profil filiere niveau licence master",
        "question": "Comment m'inscrire, créer mon compte et compléter mon dossier étudiant ?",
        "answer": (
            "Créez votre compte sur /inscription, puis complétez votre profil académique "
            "(numéro étudiant, UFR, filière et niveau L1 à M2) dans « Mon dossier »."
        ),
    },
    {
        "theme": "pieces_requises",
        "topic": "Pièces requises",
        "keywords": "justificatif justificatifs document diplome releve notes identite photo portrait",
        "question": "Quelles pièces justificatives et documents dois-je déposer ?",
        "answer": (
            "Après le paiement, déposez 4 pièces dans « Documents » (PDF, JPG, PNG ou WEBP, max 5 Mo) : "
            "pièce d'identité, relevé de notes, diplôme ou attestation, et photo d'identité."
        ),
    },
    {
        "theme": "orientation",
        "topic": "Orientation et dépôt du dossier",
        "keywords": "rdv rendez-vous creneau bureau scolarite deposer ou choisir ufr",
        "question": "Où déposer mon dossier physique, quelle UFR choisir et comment prendre rendez-vous ?",
        "answer": (
            "Votre dossier numérique se dépose en ligne par UFR (ST, SEG, LSH, SJP). "
            "Pour le dépôt des originaux, réservez un créneau dans « Rendez-vous » et présentez-vous "
            "à la scolarité de votre UFR muni de votre QR code."
        ),
    },
    {
        "theme": "suivi_financier",
        "topic": "Suivi financier et paiement",
        "keywords": "frais tarif cout prix payer paiement orange money wave free wizall carte recu",
        "question": "Quel est le montant des frais, quels moyens de paiement et comment obtenir mon reçu ?",
        "answer": (
            "Les frais s'élèvent à 25 000 FCFA (Orange Money, Wave, Free Money, Wizall ou carte). "
            "Dès confirmation, votre reçu PDF et votre QR code sont disponibles dans « Paiement »."
        ),
    },
    {
        "theme": "carte_etudiante",
        "topic": "Carte étudiante numérique",
        "keywords": "carte etudiante numerique qr code recto verso photo telecharger",
        "question": "Comment obtenir ma carte étudiante numérique et à quoi sert le QR code ?",
        "answer": (
            "Votre carte étudiante numérique (recto/verso avec QR code de vérification) est disponible "
            "dans « Mon dossier » dès la création du profil et se met à jour avec votre photo et statut."
        ),
    },
    {
        "theme": "bibliotheque_bu",
        "topic": "Accès bibliothèque (BU)",
        "keywords": "bu bibliotheque acces emprunt livre activer activation",
        "question": "Comment activer mon accès à la bibliothèque universitaire (BU) ?",
        "answer": (
            "L'accès BU est activé par un agent ou administrateur après vérification de votre dossier ; "
            "son statut apparaît sur votre carte étudiante et dans « Mon dossier »."
        ),
    },
    {
        "theme": "mot_de_passe",
        "topic": "Connexion & mot de passe",
        "keywords": "mot de passe oublie reinitialiser connexion connecter login email",
        "question": "J'ai oublié mon mot de passe ou je n'arrive pas à me connecter",
        "answer": (
            "Utilisez « Mot de passe oublié ? » sur la page /connexion pour recevoir un lien "
            "de réinitialisation par e-mail."
        ),
    },
    {
        "theme": "blocage",
        "topic": "Blocage de dossier ou paiement",
        "keywords": "bloque rejet refuse erreur echec probleme reessayer correction",
        "question": "Pourquoi mon inscription est bloquée, mon document rejeté ou mon paiement refusé ?",
        "answer": (
            "Vérifiez dans « Documents » si une pièce a été rejetée (le motif est affiché) "
            "ou dans « Paiement » si la transaction a échoué (bouton « Réessayer »)."
        ),
    },
]


class UniversityFaqChatbot:
    """Chatbot FAQ tolérant aux accents et fautes de frappe (TF-IDF char_wb + cosinus)."""

    def __init__(self) -> None:
        corpus = [
            f"{entry['theme']} {entry['topic']} {entry['keywords']} {entry['question']} {entry['answer']}"
            for entry in FAQ_ENTRIES
        ]
        self._vectorizer = TfidfVectorizer(
            strip_accents="unicode",
            lowercase=True,
            analyzer="char_wb",
            ngram_range=(3, 5),
        )
        self._matrix = self._vectorizer.fit_transform(corpus)

    def answer(self, query: str) -> dict:
        """Retourne la réponse FAQ la plus pertinente ou un message de repli."""
        cleaned = query.strip()
        if not cleaned:
            return {
                "answer": (
                    "Posez-moi une question sur l'inscription, les pièces requises, "
                    "l'orientation, le paiement, la carte étudiante, la BU ou un blocage."
                ),
                "topic": "Accueil",
                "theme": "accueil",
                "confidence": 1.0,
            }

        query_vec = self._vectorizer.transform([cleaned])
        similarities = cosine_similarity(query_vec, self._matrix)[0]
        best_idx = int(similarities.argmax())
        best_score = round(float(similarities[best_idx]), 2)

        if best_score < CONFIDENCE_THRESHOLD:
            return {
                "answer": (
                    "Je ne suis pas certain de comprendre votre demande. "
                    "Je peux vous renseigner sur : l'inscription, les pièces requises, "
                    "les rendez-vous, le paiement (25 000 FCFA), la carte étudiante, la BU ou un blocage."
                ),
                "topic": "Hors périmètre",
                "theme": "fallback",
                "confidence": best_score,
            }

        matched = FAQ_ENTRIES[best_idx]
        return {
            "answer": matched["answer"],
            "topic": matched["topic"],
            "theme": matched["theme"],
            "confidence": best_score,
        }


faq_chatbot = UniversityFaqChatbot()
