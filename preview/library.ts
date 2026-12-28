import type { State } from '../src/shared';
export type Film = {
  image: string;
  avatar: string;
  topic: string;
  title: string;
  creator: string;
  meta: string;
  duration: string;
  summary?: string;
  explanation?: string;
  bottomLine?: string;
  chapters: [number, string][];
  short?: boolean;
};
export const videos: Film[] = [
  {
    image: 'desk3',
    avatar: 'a1',
    topic: 'Technology',
    title: 'I Built a Desk Setup That Actually Helps Me Focus',
    creator: 'Alex Morgan',
    meta: '1.2M views · 3 days ago',
    duration: '12:48',
    summary: 'One monitor and a phone off the desk cut distractions.',
    explanation:
      'Alex kept looking at alerts on a second display. With only the current project in sight and the phone charging by the door, checking messages became a deliberate break.',
    bottomLine: 'Put the things that interrupt you out of reach before you start working.',
    chapters: [
      [78, 'An audit of a normal workday revealed how often notifications pulled Alex away.'],
      [267, 'One monitor replaced two, leaving only the active project visible.'],
      [494, 'A charging station by the door put the phone out of reach.'],
      [703, 'Two weeks later, Alex could work longer between interruptions.'],
    ],
  },
  {
    image: 'mount',
    avatar: 'a2',
    topic: 'Travel',
    title: '7 Days Alone in the Italian Dolomites | A Solo Hiking Film',
    creator: 'Maya Trails',
    meta: '824K views · 1 week ago',
    duration: '24:16',
    summary: 'Start early and take less crowded trails.',
    explanation:
      'The lakes were quiet before the first tour buses arrived. Hiking up from the valley also gave Maya a quieter route than the cable car.',
    chapters: [
      [114, 'Maya timed the first lake walk for sunrise, before the tour buses arrived.'],
      [426, 'A longer approach from the valley offered quieter views than the cable car route.'],
      [809, 'An afternoon storm forced a change of plans at the ridge.'],
      [1230, 'The final morning brought clear skies at a small mountain hut.'],
    ],
  },
  {
    image: 'headphones',
    avatar: 'a3',
    topic: 'Technology',
    title: 'Are Expensive Headphones Worth It? A Blind Test',
    creator: 'Sound Theory',
    meta: '392K views · 2 days ago',
    duration: '9:34',
    summary: 'The $60 headphones beat the $350 pair in a blind test.',
    explanation:
      'At the same volume, most listeners struggled to tell the pairs apart. The expensive pair had a clearer advantage on flights, where its noise cancellation made a difference.',
    bottomLine: 'The upgrade made the most sense for frequent flyers.',
    chapters: [
      [54, 'The listening test used the same tracks with the volume matched.'],
      [198, 'Listeners struggled to tell the two models apart.'],
      [421, 'The premium pair stood out on long flights thanks to its better noise cancellation.'],
    ],
  },
  {
    image: 'space',
    avatar: 'orbit',
    topic: 'Science',
    title: 'What Happens When You Leave Earth’s Orbit?',
    creator: 'Beyond Earth',
    meta: '2.4M views · 5 days ago',
    duration: '16:52',
    summary: 'The spacecraft leaves Earth’s orbit and starts orbiting the Sun.',
    explanation:
      'A well-timed engine burn changes the path of the spacecraft. Once it escapes Earth’s pull, it still travels around the Sun.',
    chapters: [
      [48, 'An orbit is a continuous fall around a planet.'],
      [309, 'A well-timed engine burn changes the shape of the orbit.'],
      [731, 'After escape, the spacecraft still travels around the Sun.'],
    ],
  },
  {
    image: 'japan',
    avatar: 'a5',
    topic: 'Travel',
    title: 'A Slow Weekend in Kyoto’s Oldest Streets',
    creator: 'Emi Tanaka',
    meta: '178K views · 1 day ago',
    duration: '18:25',
    summary: 'Emi spent the weekend exploring one Kyoto neighborhood.',
    explanation:
      'Staying close to the market left time to visit a ceramicist and walk the same lanes after the light changed.',
    chapters: [
      [98, 'Emi started at the eastern end of the old market.'],
      [382, 'A ceramicist shared the steps behind the blue glaze.'],
      [755, 'Returning at dusk transformed the usually busy lanes.'],
    ],
  },
  {
    image: 'house',
    avatar: 'form',
    topic: 'Design',
    title: 'Inside a Modern Home Built Around a Single Tree',
    creator: 'Fieldwork',
    meta: '913K views · 2 weeks ago',
    duration: '14:07',
    summary: 'Two wings form a courtyard around the old oak.',
    explanation:
      'The architects used the tree’s canopy to set the distance between the two wings. The courtyard brings in daylight while deep eaves shade the glass.',
    chapters: [
      [65, 'The existing oak dictated the footprint.'],
      [218, 'Two volumes create an open courtyard around the canopy.'],
      [556, 'Deep eaves shade the glass walls during summer.'],
    ],
  },
  {
    image: 'bread',
    avatar: 'a8',
    topic: 'Cooking',
    title: 'The Secret to a Better Sourdough Crust',
    creator: 'Bread Lab',
    meta: '85K views · 4 days ago',
    duration: '8:43',
    summary: 'Bake under a lid, then uncover to brown the crust.',
    explanation:
      'The lid traps steam so the dough can keep expanding before the crust sets. Taking the lid off later lets the surface dry and brown.',
    chapters: [
      [39, 'Two identical loaves went into preheated pots.'],
      [165, 'A lid trapped steam for the first half of baking.'],
      [378, 'Removing it at the end browned the crust.'],
    ],
  },
  {
    image: 'vinyl',
    avatar: 'records',
    topic: 'Music',
    title: 'Late Night Vinyl Sessions • DJ Mix Vol. 3',
    creator: 'After Hours',
    meta: '563K views · 6 days ago',
    duration: '58:23',
    chapters: [],
  },
  {
    image: 'surfer',
    avatar: 'a9',
    topic: 'Sports',
    title: 'What I Learned After 100 Days of Surfing',
    creator: 'Kai West',
    meta: '332K views · 8 days ago',
    duration: '11:15',
    summary: 'Position yourself where the wave breaks before you paddle in.',
    explanation:
      'Kai used to spend most of each session paddling against the current. Watching successive waves break helped him find a better starting point.',
    chapters: [
      [55, 'Early sessions were spent paddling against the current.'],
      [309, 'Waiting for the best position made each attempt easier.'],
      [538, 'By day 100, Kai could catch waves consistently.'],
    ],
  },
  {
    image: 'tokyo',
    avatar: 'a5',
    topic: 'Travel',
    title: 'Shibuya after dark #Shorts',
    creator: 'Emi Tanaka',
    meta: '56K views · 2 days ago',
    duration: '0:40',
    short: true,
    summary: 'Rain turned the street into a mirror for neon signs.',
    explanation: 'Emi lowered the camera to catch the signs reflected in the wet road.',
    chapters: [
      [3, 'The first frames lacked contrast.'],
      [14, 'Neon signs reflected off the wet road.'],
      [30, 'A low camera angle caught the reflections.'],
    ],
  },
];
export const stateOf = (v: Film): State =>
  v.summary
    ? {
        kind: 'ready',
        result: {
          sentence: v.summary,
          explanation: v.explanation,
          bottomLine: v.bottomLine,
          points: v.chapters.map(([time, text]) => ({ text, time })),
        },
      }
    : { kind: 'missing' };
