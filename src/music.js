"use strict";

// One entry point for the My songs / Top artists pickers.
// Spotify first (when SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET are set and Spotify is healthy),
// otherwise the existing iTunes search. Saved songs and artists keep working either way.

const spotify = require("./spotify");
const songs = require("./song");

let lastFallbackReason = "";

function logFallback(reason) {
  if (reason === lastFallbackReason) return; // one line per change, not one per search
  lastFallbackReason = reason;
  if (reason !== "no-credentials") console.warn("[music] Spotify search unavailable, using iTunes (" + reason + ")");
}

async function searchMusic(kind, term, { offset, userId, spotifyFetch, itunesFetch } = {}) {
  const isArtist = kind === "artist";
  const off = Math.max(0, Math.floor(Number(offset) || 0));
  if (spotify.configured()) {
    try {
      const out = await (isArtist ? spotify.searchArtists : spotify.searchTracks)(term, { offset: off, userId, fetchImpl: spotifyFetch });
      if (lastFallbackReason) { lastFallbackReason = ""; console.log("[music] Spotify search is back"); }
      return { results: out.results, source: "spotify", hasMore: out.hasMore, nextOffset: out.nextOffset };
    } catch (err) {
      if (!(err instanceof spotify.SpotifyUnavailable)) throw err; // per-user rate limit etc. is shown to the member
      logFallback(err.reason);
    }
  } else {
    logFallback("no-credentials");
  }
  // Fallback (iTunes has no paging; a "Show more" request after a fallback just ends the list).
  if (off > 0) return { results: [], source: "apple", hasMore: false, nextOffset: 0 };
  const out = isArtist
    ? await songs.searchArtists(term, { userId, fetchImpl: itunesFetch })
    : await songs.searchSongs(term, { userId, fetchImpl: itunesFetch });
  return { results: out.results, source: "apple", hasMore: false, nextOffset: 0 };
}

module.exports = { searchMusic };
