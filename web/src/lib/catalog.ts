import { AudioWaveform, Drum, Guitar, Mic, MicVocal, Piano, Users, Music4 } from "lucide-react";

/** Customer-facing artist categories, each mapping to one or more API categories. */
export const CATEGORY_GROUPS = [
  { key: "singers", label: "Singers", te: "గాయకులు", blurb: "Solo voices and duets", api: "solo_singer,duet", Icon: MicVocal },
  { key: "worship", label: "Worship Leaders", te: "ఆరాధనా నాయకులు", blurb: "Lead the congregation", api: "worship_leader", Icon: Mic },
  { key: "choirs", label: "Choirs", te: "గాయక బృందాలు", blurb: "Carols, hymns and weddings", api: "choir", Icon: Users },
  { key: "bands", label: "Worship Bands", te: "బ్యాండ్‌లు", blurb: "Full live sound", api: "worship_band", Icon: AudioWaveform },
  { key: "keys", label: "Keyboard Players", te: "కీబోర్డ్", blurb: "Accompaniment and solos", api: "keyboardist", Icon: Piano },
  { key: "guitar", label: "Guitarists", te: "గిటార్", blurb: "Acoustic, electric, bass", api: "guitarist,bassist", Icon: Guitar },
  { key: "drums", label: "Drummers", te: "డ్రమ్స్", blurb: "Drums and octapad", api: "drummer,octapad", Icon: Drum },
  { key: "instruments", label: "Instrumentalists", te: "వాద్యకారులు", blurb: "Violin, flute, tabla", api: "violinist,flutist,tabla", Icon: Music4 },
] as const;

/** Editorial imagery for event types (CC0 stock photography in /public/images). */
export const EVENT_SHOWCASE = [
  { value: "church_wedding", label: "Church Weddings", sub: "Processional, vows and hymns", img: "/images/event-wedding.webp" },
  { value: "reception", label: "Receptions", sub: "Joyful evening sets", img: "/images/event-reception.webp" },
  { value: "gospel_meeting", label: "Gospel Meetings", sub: "Crusades and conventions", img: "/images/event-gospel.webp" },
  { value: "christmas", label: "Christmas & Carols", sub: "Choirs for the season", img: "/images/event-christmas.webp" },
  { value: "worship_night", label: "Worship Nights", sub: "Bands that lead the room", img: "/images/event-worship.webp" },
  { value: "church_anniversary", label: "Church Anniversaries", sub: "Celebrate the years of grace", img: "/images/event-anniversary.webp" },
  { value: "prayer_meeting", label: "Birthday & Prayer Meetings", sub: "Intimate family gatherings", img: "/images/event-choir.webp" },
  { value: "memorial", label: "Memorial Services", sub: "Hymns of comfort", img: "/images/event-memorial.webp" },
] as const;

/** Placeholder image by category, used only when an artist has not uploaded a photo. */
export function fallbackPhoto(category: string) {
  if (["choir"].includes(category)) return "/images/artist-choir.webp";
  if (["worship_band"].includes(category)) return "/images/artist-band.webp";
  if (["keyboardist"].includes(category)) return "/images/artist-keys.webp";
  if (["violinist", "flutist", "tabla"].includes(category)) return "/images/artist-strings.webp";
  return "/images/stage-mic.webp";
}

/** Lead performers (Singers section) vs accompanying musicians (Musicians section). */
export const SINGER_CATEGORIES = ["solo_singer", "worship_leader", "duet", "choir", "worship_band"];
export const MUSICIAN_CATEGORIES = ["keyboardist", "octapad", "drummer", "guitarist", "bassist", "violinist", "flutist", "tabla"];
export const isSingerCategory = (c: string) => SINGER_CATEGORIES.includes(c);
