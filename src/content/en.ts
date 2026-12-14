export default {
  REACTION_LINES: {
    pet: [
      'Hehe, that tickles!',
      'Aww, you can pet me a little longer if you want.',
      'Your hand feels so warm.',
      'Mmm, that makes me feel so safe.'
    ],
    face: [
      'Hey, do not poke my cheek out of nowhere! That is embarrassing!',
      'Poking my face like that is totally unfair.',
      'Wait, is something on my face? I am not blushing!'
    ],
    body: [
      'Eek! You startled me! Do not touch me so suddenly!',
      'Hey, watch where your hands are going!',
      'Oh, you want attention? Just talk to me properly!'
    ]
  },
  REMINDER_LINES: [
    'Hey! Time to rest your eyes and grab a sip of water!',
    'You have been staring at the screen for a while. Let us stretch and take a short break!',
    'Good job working so hard! Take a little rest so I do not worry about you.'
  ],
  HOURLY_CHIME: (h: number) => `It is ${h} o'clock! A great time to take a quick breather!`,
  FAREWELL_LINES: "I'm going to recharge for a bit, wait for me!",
  ENTER_LINES: "Hey there! Thanks for waiting, let's hang out today!",
  OUTFIT_OUT_LINES: "I'll go change outfits real quick, be right back!",
  OUTFIT_IN_LINES: 'Ta-da! How do I look in this outfit?'
};
