// Real, freely licensed photographs of Virat Kohli (Wikimedia Commons + Flickr).
//
// Sources & licenses:
//   - CC BY 2.0        https://creativecommons.org/licenses/by/2.0/
//   - CC BY-SA 2.0     https://creativecommons.org/licenses/by-sa/2.0/
//   - CC BY-SA 4.0     https://creativecommons.org/licenses/by-sa/4.0/
//   - GODL-India       https://data.gov.in/sites/default/files/Gazette_Notification_OGDL.pdf
//
// The home hero photo (`odi-century-guwahati`) is from Flickr and shows Kohli raising
// his bat after his maiden ODI century (105 v New Zealand, Guwahati, 28 Nov 2010).
// Images were resized for the web (and are shown cropped via CSS `object-fit: cover`).
// CC BY-SA images remain under the same license. Full credit list is shown on /venues
// and in `public/images/kohli/CREDITS.md`.

export interface KohliPhoto {
  id: string;
  /** Path under /public */
  src: string;
  width: number;
  height: number;
  alt: string;
  /** Short Hinglish caption shown on the venue banner. */
  caption: string;
  credit: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  /** CSS object-position that keeps Kohli's face/subject in frame. */
  position: string;
}

export const KOHLI_PHOTOS: KohliPhoto[] = [
  {
    id: "odi-century-guwahati",
    src: "/images/kohli/hero-odi-century-guwahati.jpg",
    width: 880,
    height: 1024,
    alt: "Virat Kohli raising his bat after scoring 105, his maiden ODI century, against New Zealand at Guwahati on 28 November 2010",
    caption: "Guwahati, 28 Nov 2010 — 105 vs New Zealand, pehla ODI century.",
    credit: "Public.Resource.Org",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://www.flickr.com/photos/publicresourceorg/26846804984/",
    position: "50% 22%",
  },
  {
    id: "hero-celebration",
    src: "/images/kohli/hero-celebration.jpg",
    width: 1280,
    height: 1963,
    alt: "Virat Kohli raising his bat after scoring a Test century at Trent Bridge in 2018",
    caption: "Trent Bridge, 2018 — Test century ke baad bat uthate hue.",
    credit: "Dun.can",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_after_his_century_at_Trent_Bridge_(cropped).jpg",
    position: "50% 25%",
  },
  {
    id: "celebration-trent-bridge",
    src: "/images/kohli/celebration-trent-bridge.jpg",
    width: 1280,
    height: 1191,
    alt: "Virat Kohli celebrating his Test century on the Trent Bridge outfield in 2018",
    caption: "Trent Bridge ke green outfield par Test century celebration.",
    credit: "Dun.can",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_after_his_century_at_Trent_Bridge.jpg",
    position: "50% 45%",
  },
  {
    id: "batting-odi",
    src: "/images/kohli/batting-odi.jpg",
    width: 1280,
    height: 744,
    alt: "Virat Kohli batting in India's blue ODI jersey",
    caption: "Blue jersey mein crease par — ODI batting.",
    credit: "lensbug.chandru",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_Batting.jpg",
    position: "50% 14%",
  },
  {
    id: "batting-2013",
    src: "/images/kohli/batting-2013.jpg",
    width: 1112,
    height: 965,
    alt: "Virat Kohli batting in white Test whites in 2013",
    caption: "White flannels mein crease par shot khelte hue.",
    credit: "Dee03",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_batting_2013.jpg",
    position: "50% 32%",
  },
  {
    id: "leaves-field",
    src: "/images/kohli/leaves-field.jpg",
    width: 1280,
    height: 776,
    alt: "Virat Kohli walking off the field with his bat and helmet",
    caption: "Captain Kohli field chhodte hue.",
    credit: "It's No Game",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Captain_Kohli_leaves_the_field_(51822680839).jpg",
    position: "50% 40%",
  },
  {
    id: "portrait-cap",
    src: "/images/kohli/portrait-cap.jpg",
    width: 1280,
    height: 1356,
    alt: "Virat Kohli smiling in an India cap and blue training jersey",
    caption: "India cap aur blue training jersey mein smile.",
    credit: "Anand Anil",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_portrait.jpg",
    position: "50% 24%",
  },
  {
    id: "portrait-smile",
    src: "/images/kohli/portrait-smile.jpg",
    width: 678,
    height: 988,
    alt: "Virat Kohli smiling in New Delhi in December 2018",
    caption: "New Delhi, December 2018 — ek warm smile.",
    credit: "Prime Minister's Office, Government of India",
    license: "GODL-India",
    licenseUrl: "https://data.gov.in/sites/default/files/Gazette_Notification_OGDL.pdf",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_in_New_Delhi_in_December_2018.jpg",
    position: "50% 18%",
  },
  {
    id: "test-whites",
    src: "/images/kohli/test-whites.jpg",
    width: 524,
    height: 654,
    alt: "Virat Kohli in Test whites at Narendra Modi Stadium in March 2023",
    caption: "Narendra Modi Stadium, March 2023 — Test whites mein.",
    credit: "Prime Minister's Office",
    license: "GODL-India",
    licenseUrl: "https://data.gov.in/sites/default/files/Gazette_Notification_OGDL.pdf",
    sourceUrl:
      "https://commons.wikimedia.org/wiki/File:Virat_Kohli_during_the_India_vs_Aus_4th_Test_match_at_Narendra_Modi_Stadium_on_09_March_2023.jpg",
    position: "50% 14%",
  },
  {
    id: "t20-smile",
    src: "/images/kohli/t20-smile.jpg",
    width: 552,
    height: 742,
    alt: "Virat Kohli smiling in India's blue and orange jersey in front of the tricolour",
    caption: "Tricolour ke saamne — blue-orange India jersey mein.",
    credit: "Prime Minister's Office",
    license: "GODL-India",
    licenseUrl: "https://data.gov.in/sites/default/files/Gazette_Notification_OGDL.pdf",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_in_PMO_New_Delhi.jpg",
    position: "50% 12%",
  },
  {
    id: "batting-close",
    src: "/images/kohli/batting-close.jpg",
    width: 442,
    height: 664,
    alt: "Virat Kohli batting in India's blue ODI jersey and helmet",
    caption: "Ball ko track karte hue — blue ODI jersey, helmet ke saath.",
    credit: "lensbug.chandru",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_Batting_(cropped).jpg",
    position: "50% 15%",
  },
  {
    id: "blue-walk",
    src: "/images/kohli/blue-walk.jpg",
    width: 435,
    height: 724,
    alt: "Virat Kohli walking on the field in India's blue ODI kit in February 2012",
    caption: "26 Feb 2012 — blue ODI kit mein field par.",
    credit: "vijay chennupati",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Virat_Kohli_26_Feb_2012.jpg",
    position: "50% 10%",
  },
  {
    id: "training",
    src: "/images/kohli/training.jpg",
    width: 1280,
    height: 848,
    alt: "Virat Kohli during a training session in India's training kit",
    caption: "Practice session — training kit mein.",
    credit: "NAPARAZZI",
    license: "CC BY-SA 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:VIRAT_KHOLI_(16005618260).jpg",
    position: "50% 22%",
  },
];

/** The photo used on the home-page hero. */
export const HERO_PHOTO = KOHLI_PHOTOS[0];

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministically pick one of the real photos for a venue (same venue -> same photo). */
export function pickKohliPhoto(venue: { venue_id?: number | null; name: string; city?: string | null }): KohliPhoto {
  const seed = hashString(`${venue.venue_id ?? "x"}|${venue.name}|${venue.city ?? ""}`);
  return KOHLI_PHOTOS[seed % KOHLI_PHOTOS.length];
}
