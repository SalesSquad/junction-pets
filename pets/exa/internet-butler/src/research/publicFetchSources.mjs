/** Preserve source attribution across the existing keyless fetch and brief surfaces. */
import {canonicalJson,sha256Hex} from "../lib/council.ts";
import {candidateUrl} from "./openai-discovery.mjs";

export async function fetchPublicSources(input, { observed, fetchOne }) {
  const keys = input && typeof input === "object" && !Array.isArray(input) ? Object.keys(input).sort() : [];
  const urls = input?.urls;
  if (keys.join(",") !== "scope,urls" || input.scope !== "public" || !Array.isArray(urls) ||
      urls.length < 1 || urls.length > 3 || new Set(urls).size !== urls.length ||
      !urls.every(url => typeof url === "string" && candidateUrl(url) === url && observed.has(url))) {
    throw Error("invalid public source request");
  }
  const sources = [];
  let rateLimited = false;
  for (const url of urls) {
    if (rateLimited) {
      sources.push({url, status:"not_attempted_rate_limit", capture:null});
      continue;
    }
    let excerpt;
    try {
      excerpt = await fetchOne({urls:[url], maxCharacters:4000});
    } catch (error) {
      rateLimited = error?.statusCode === 429;
      sources.push({url, status:rateLimited ? "rate_limited" : "unavailable", capture:null});
      continue;
    }
    if (typeof excerpt !== "string" || !excerpt.trim() || excerpt.length > 16000 || !excerpt.isWellFormed()) {
      sources.push({url, status:"unavailable", capture:null});
      continue;
    }
    const body = {schema:"butler.public-fetch-capture/v1", provider:"exa-keyless", scope:"public",
      requestedUrls:[url], excerpt, authority:"provider-output-only", trainingEligible:false, publicationEligible:false};
    sources.push({url, status:"captured", capture:{...body, captureDigest:await sha256Hex(canonicalJson(body))}});
  }
  return {schema:"butler.public-fetch-sources/v1", provider:"exa-keyless", scope:"public",
    publisherBytesAuthenticated:false, sources};
}
