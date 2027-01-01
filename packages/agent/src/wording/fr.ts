import type { Wording } from './en.ts';

// The same lines in French. They avoid words that would give Eara a gender.

export const fr: Wording = {
  locale: 'fr-FR',

  reply: {
    introduction: (name, role, company) =>
      `Je m'appelle ${name}, je suis une IA et je travaille pour ${company} (${role}). Je retiens ce qui a été décidé et promis dans les conversations auxquelles vous avez accès, et je montre d'où vient chaque réponse. Demandez-moi une décision, une promesse ou une date.`,
    hello: (firstName) => `Bonjour ${firstName},`,
    nothingYet: "Je n'ai encore rien à ce sujet.",
    couldNotLook:
      "Je n'ai pas pu chercher partout : un service dont j'ai besoin ne répond pas en ce moment. Redemandez-moi dans quelques minutes.",
    ranOut:
      "Je n'ai pas eu le temps de trouver une bonne réponse. Redemandez-moi, ou une chose à la fois.",
    stopped:
      "Je n'ai pas pu terminer : un service dont j'ai besoin ne répond pas en ce moment. Dites « réessaie » et je reprendrai où j'en étais.",
    foundSoFar: (found) =>
      `J'avais trouvé ${found} ${found === 1 ? 'élément' : 'éléments'} jusque-là.`,
  },

  approval: {
    ask: 'Je le fais ?',
    declined: 'Pas de souci, je laisse comme ça.',
    done: "C'est fait.",
    expired:
      "Cette demande a attendu trop longtemps, alors je n'ai rien fait. Redemandez-moi si vous le voulez toujours.",
    unsure: 'Je ne sais pas si ça a marché. Vérifiez avant de me redemander.',
    failed: "Ça n'a pas marché, alors rien n'a changé.",
    alreadyTried: "Je l'ai déjà fait, ou j'ai déjà essayé, alors je ne recommence pas.",
  },

  changes: {
    done: '(Le changement demandé a été fait.)',
    earlierDone: '(Le changement précédent a été fait.)',
    notDone: "(Rien n'a été réservé ni modifié.)",
    notAll: "(Tout n'a pas été fait : le dernier changement n'a pas abouti.)",
    unknown: '(Je ne sais pas si ça a abouti : vérifiez avant de réessayer.)',
  },

  privacy: {
    privateOnly: 'Je ne peux pas partager ça ici : demandez-moi en message privé.',
    secrets: {
      private_key: 'une clé privée',
      api_key: 'une clé API',
      token: "un jeton d'accès",
      card: 'un numéro de carte',
      iban: 'un IBAN',
      password: 'un mot de passe',
    },
    leftOut: (what) =>
      `(J'ai laissé de côté ce qui semblait être ${what}. Je ne garde pas ce genre d'information.)`,
  },

  memory: {
    correct: (content) => `Corriger ce que je retiens ainsi : « ${content} »`,
    forget: (text) => `Je vais oublier ceci définitivement : « ${text} »`,
    forgetAll: (texts) =>
      `Je vais oublier ceci définitivement :\n${texts.map((text) => `- « ${text} »`).join('\n')}`,
    forgetConversation: (title, date) =>
      `Je vais oublier définitivement toute la conversation${title === null ? '' : ` « ${title} »`}${date === null ? '' : ` du ${date}`}, et ce que j'en ai appris.`,
    forgotten: "C'est oublié, définitivement.",
    mergePeople: (duplicate, real, realIsMember) =>
      `Je vais considérer ${duplicate} et ${real} comme une seule personne : ${real}. ${realIsMember ? `Cette personne verra tout ce à quoi ${duplicate} a participé, réunions privées comprises.` : `Si cette personne rejoint l'entreprise un jour, elle verra tout ce à quoi ${duplicate} a participé, réunions privées comprises.`} Vérifiez bien que c'est la même personne. Pour annuler, dites-moi que ce n'est pas la même.`,
    mergeTopics: (duplicate, real) =>
      `Je vais considérer « ${duplicate} » et « ${real} » comme une seule et même chose. Personne n'en voit plus qu'avant. Pour annuler, dites-moi que ce n'est pas la même.`,
    merged: (duplicate, real) => `${duplicate} et ${real} ne font plus qu'un.`,
    splitPeople: (duplicate, real) =>
      `Je vais de nouveau considérer ${duplicate} et ${real} comme deux personnes. ${real} ne voit plus ce qui ne concernait que ${duplicate}. Ce que j'ai appris entre-temps reste à ${real}.`,
    splitTopics: (duplicate, real) =>
      `Je vais de nouveau considérer « ${duplicate} » et « ${real} » comme deux choses différentes.`,
    separated: (duplicate, real) => `J'ai de nouveau séparé ${duplicate} et ${real}.`,
  },

  booking: {
    meeting: ({ title, day, from, to, timezone, people }) =>
      `« ${title} » le ${day}, ${from}–${to} (${timezone}), ${people.length === 0 ? 'sans autre participant' : `avec ${people.join(', ')}`}`,
    propose: (meeting, hasGuests) =>
      `Réserver ${meeting}, dans votre Google Agenda.${hasGuests ? ' Les participants reçoivent une invitation.' : ''}`,
    booked: (meeting) => `C'est réservé : ${meeting}.`,
    notSetUp: 'Les agendas ne sont pas configurés.',
    connect: "Connectez d'abord votre Google Agenda, depuis la page Integrations.",
    reconnect: 'Reconnectez votre agenda pour que je puisse y ajouter des événements.',
    unknownPerson: (name) =>
      `Qui est ${name} ? Je ne peux inviter que des membres de l'équipe, par leur nom.`,
    whichPerson: (name) =>
      `De quel ou quelle ${name} s'agit-il ? Plusieurs membres portent ce nom : donnez le nom complet.`,
    invalidTime: "Cette date ou cette heure n'est pas valide.",
    timePassed: 'Cette heure est déjà passée.',
    notAsAsked: 'Quelque chose a été ajouté, mais pas comme demandé : vérifiez votre agenda.',
  },

  meetings: {
    join: (link) => `Rejoindre ${link} maintenant.`,
    onMyWay: "J'arrive. Acceptez-moi quand je demande à entrer.",
    sendLink: 'Envoyez-moi le lien de la réunion et je la rejoins.',
    noTimeLeft:
      "Votre entreprise a utilisé tout son temps de réunion pour aujourd'hui, je ne peux donc pas venir. Redemandez-moi après minuit UTC.",
    untitled: 'votre réunion',
  },

  teammates: {
    propose: (name, text) => `J'envoie ceci à ${name} : « ${text} »`,
    sent: (name) => `C'est parti pour ${name}.`,
    unknown: (name) =>
      `Je ne peux écrire qu'aux membres de l'équipe, et je n'y trouve pas ${name}.`,
    which: (name) => `Plusieurs personnes s'appellent ${name}. Laquelle, avec son nom complet ?`,
  },

  whoIsHere: {
    question: (title) => `Qui est dans « ${title} » ?`,
    ask: ({ title, people }) => {
      const names = people.map(
        ({ name, isInviter, isTwice }) =>
          `${isInviter ? 'vous' : name}${isTwice ? ' (deux fois)' : ''}`,
      );
      const onlyYou = people.length === 1 && people[0]?.isInviter === true;
      const isIt = onlyYou ? 'Est-ce bien vous ?' : 'Est-ce bien cela ?';
      const list = new Intl.ListFormat('fr').format(names);
      return `Je vois ${list} dans « ${title} ». ${isIt}\n\nN'importe qui peut taper un nom, alors je n'utilise que ce qui se dit pendant l'appel tant que vous n'avez pas dit oui.`;
    },
    confirmed: (title) =>
      `Merci. Je peux maintenant utiliser ce que je sais dans « ${title} », dans la limite de ce que chacun peut voir.`,
  },

  followUp: {
    subject: (to) => `Votre message de suivi pour ${to}`,
    asked: (to, call) => `Rédige le message de suivi pour ${to} après ${call}`,
    draft: (to, call, { text, missing }) =>
      `Voici un message de suivi pour ${to} après ${call}. Envoyez-le vous-même s'il vous convient :\n\n${text}${missing === null ? '' : `\n\nAvant de l'envoyer : ${missing}`}`,
    none: (to, call, why) =>
      `Je n'enverrais pas de message de suivi à ${to} après ${call}. ${why ?? "Je n'y ai rien trouvé qui en demande un."}`,
    unsure: (to, call, missing) =>
      `J'ai essayé d'écrire un message de suivi pour ${to} après ${call}, mais aucun ne me convient. ${missing ?? 'Dites-moi ce que vous voulez y mettre et je réessaie.'}`,
    changeHere:
      'Vous le voulez autrement ? Dites-le-moi, par exemple « plus court » ou « enlève le prix ».',
    changeInChat:
      'Vous le voulez autrement ? Dites-le-moi dans une conversation, par exemple « plus court » ou « enlève le prix ».',
    noCall: (who) =>
      `Je ne trouve pas d'appel récent avec ${who ?? "quelqu'un de l'extérieur"} auquel vous étiez, alors je n'ai rien à quoi donner suite.`,
  },

  notes: {
    note: (request) => `À noter pour après la réunion : « ${request} »`,
    willDo: (request) =>
      `C'est noté pour après la réunion, je m'en occuperai dans votre chat privé : « ${request} »`,
    willRemind: (request) =>
      `C'est noté, mais je ne peux pas le faire moi-même. Je vous l'enverrai après la réunion : « ${request} »`,
    drop: (request) => `Retirer la note : « ${request} »`,
    dropped: (request) => `La note est retirée : « ${request} »`,
    missing: "Je n'ai pas noté cela.",
  },

  github: {
    createIssue: ({ repo, title, body, isPublic }) =>
      `Ouvrir ce ticket dans ${repo}, en votre nom :\n\n« ${title} »\n\n${body}${isPublic ? '\n\nCe dépôt est public : tout le monde peut le lire.' : ''}`,
    comment: ({ where, title, body, isPublic }) =>
      `Commenter ${where} (« ${title} »), en votre nom :\n\n${body}${isPublic ? '\n\nCe dépôt est public : tout le monde peut le lire.' : ''}`,
    closeIssue: (where, title, reason) =>
      `Fermer ${where} (« ${title} ») comme ${reason === 'completed' ? 'terminé' : 'non prévu'}.`,
    created: (title, url) => `Le ticket « ${title} » est ouvert : ${url}`,
    commented: (url) => `Le commentaire est ajouté : ${url}`,
    closed: (url) => `Le ticket est fermé : ${url}`,
    connect: "Connectez d'abord votre GitHub, depuis la page Integrations.",
    missing:
      'Je ne trouve pas cela sur GitHub, ou vous ne pouvez pas le voir avec les dépôts que vous avez choisis.',
    notAnIssue: "C'est une pull request, et je ne ferme que des tickets.",
    alreadyClosed: 'Ce ticket est déjà fermé.',
    refused:
      "GitHub a refusé, donc rien n'a changé. Vous ou l'application GitHub d'Eara n'avez peut-être pas le droit de modifier les tickets de ce dépôt.",
  },

  data: {
    periods: { 90: '90 jours', 365: '1 an' },
    keptForGood: 'Les conversations et les réponses sont gardées sans limite de durée.',
    keptFor: (period) =>
      `Les conversations et les réponses sont gardées ${period}, puis effacées. Ce qui en a été retenu reste.`,
    keepForGood:
      'Je garderai désormais les conversations et mes réponses sans limite de durée. Ce qui a déjà été effacé ne peut pas revenir.',
    keepFor: (period) =>
      `Je garderai les conversations et mes réponses pendant ${period}, pour tout le monde. Ce qui est plus ancien est effacé définitivement dans l'heure, et le reste le sera en atteignant cet âge. Ce que j'en ai appris reste, sans les citations.`,
    sendMine: 'Vous envoyer un fichier de vos données, à votre adresse de connexion.',
    onItsWay: 'Vos données sont en route vers votre adresse de connexion.',
    sentAlready:
      "Vous les avez déjà demandées il y a moins d'une heure : c'est cet e-mail qu'il faut chercher.",
    remove: (name, email) =>
      `Je vais retirer ${name} (${email}) de l'entreprise. Son accès s'arrête tout de suite, et je lui envoie ses données par e-mail. Ce que cette personne était seule à voir est effacé 30 jours après cet e-mail. Ce que l'équipe partage reste, et les groupes qu'elle a reliés continuent à votre nom. Le lien d'invitation actuel ne marche plus, donc personne ne peut s'en servir pour revenir.`,
    removed: (name) => `${name} n'a plus accès.`,
  },
};
