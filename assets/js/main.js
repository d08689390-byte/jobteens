// ==========================================
// 1. LIST OF HOSTED JOB HTML PAGES
// ==========================================
// Add the URLs to your published employer HTML job pages here:
const JOB_PAGE_URLS = [
 jobs.jobteens.co.uk
];

let cachedJobs = [];

// ==========================================
// 2. GBA-STYLE INTRO ANIMATION
// ==========================================
window.addEventListener("load", () => {
  const sound = document.getElementById("gba-sound");
  if (!sound) return;

  const letters = ["l-J", "l-O", "l-B", "l-T", "l-E1", "l-E2", "l-N", "l-S"];

  function whiteFlash() {
    const flash = document.getElementById("white-flash");
    if (!flash) return;
    flash.style.opacity = "1";
    setTimeout(() => {
      flash.style.opacity = "0";
    }, 120);
  }

  sound.play().catch(() => {});

  letters.forEach((id, index) => {
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.style.opacity = "1";
        el.style.transform = "scale(1) translate(0, 0)";
      }
    }, 300 * index);
  });

  // SLAM EFFECT + WHITE FLASH
  setTimeout(() => {
    letters.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.add("slam");
    });
    whiteFlash();
  }, 300 * letters.length + 200);

  // RAINBOW PIXEL MORPH
  setTimeout(() => {
    const container = document.getElementById("letters-container");
    if (container) container.classList.add("rainbow");
  }, 300 * letters.length + 600);

  // TAGLINE FADE-IN
  setTimeout(() => {
    const tagline = document.getElementById("intro-tagline");
    if (tagline) tagline.style.opacity = "1";
  }, 300 * letters.length + 1200);

  // FADE OUT INTRO
  setTimeout(() => {
    const intro = document.getElementById("intro-screen");
    if (intro) {
      intro.style.transition = "opacity 1s ease";
      intro.style.opacity = "0";
    }
  }, 300 * letters.length + 2500);

  // SHOW WEBSITE
  setTimeout(() => {
    const intro = document.getElementById("intro-screen");
    const site = document.getElementById("site-content");
    if (intro) intro.style.display = "none";
    if (site) site.style.display = "block";
  }, 300 * letters.length + 3500);
});

// ==========================================
// 3. FETCH & PARSE HOSTED HTML JOB PAGES
// ==========================================
async function fetchJobFromHtml(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;

    const htmlText = await response.text();
    const doc = new DOMParser().parseFromString(htmlText, "text/html");

    const getMeta = (name) =>
      doc.querySelector(`meta[name="${name}"]`)?.getAttribute("content")?.trim() || "";

    return {
      url,
      title: getMeta("job:title") || doc.querySelector("h1")?.textContent?.trim() || doc.title || "Untitled Role",
      company: getMeta("job:company") || "Employer",
      location: getMeta("job:location") || "UK",
      min_age: parseInt(getMeta("job:min_age"), 10) || 13,
      max_age: parseInt(getMeta("job:max_age"), 10) || 17,
      neurodivergent_eligible: getMeta("job:nd_eligible") === "true",
      wage: parseFloat(getMeta("job:wage")) || 0,
      tags: getMeta("job:tags") ? getMeta("job:tags").split(",").map((t) => t.trim()) : []
    };
  } catch (err) {
    console.warn(`Failed to load job HTML from ${url}:`, err);
    return null;
  }
}

async function loadAllHtmlJobs() {
  if (JOB_PAGE_URLS.length === 0) {
    cachedJobs = [];
    renderJobs(cachedJobs);
    return;
  }

  const results = await Promise.all(JOB_PAGE_URLS.map(fetchJobFromHtml));
  cachedJobs = results.filter(Boolean);
  renderJobs(cachedJobs);
}

// ==========================================
// 4. FILTERING & RENDERING UI
// ==========================================
function matchesFilter(job, age, location, minWage, keyword) {
  if (age !== null) {
    if (age === 18 && !job.neurodivergent_eligible && job.max_age < 18) {
      return false;
    } else if (age < job.min_age || age > job.max_age) {
      return false;
    }
  }

  if (location && !job.location.toLowerCase().includes(location.toLowerCase())) {
    return false;
  }

  if (minWage !== null && job.wage < minWage) {
    return false;
  }

  if (keyword) {
    const q = keyword.toLowerCase();
    const searchable = [job.title, job.company, job.location, ...job.tags]
      .join(" ")
      .toLowerCase();

    if (!searchable.includes(q)) return false;
  }

  return true;
}

function renderJobs(jobs) {
  const container = document.getElementById("jobs-list");
  if (!container) return;

  container.innerHTML = "";

  if (!jobs || jobs.length === 0) {
    container.innerHTML = `<p>Sorry, there are currently no matching jobs. Check back soon or update your filter settings.</p>`;
    return;
  }

  jobs.forEach((job) => {
    const div = document.createElement("div");
    div.className = "job-card";
    const wageText = job.wage > 0 ? `£${job.wage.toFixed(2)}/hr` : "Wage TBC";

    div.innerHTML = `
      <h3><a href="${job.url}">${job.title}</a></h3>
      <p><strong>${job.company}</strong> — ${job.location}</p>
      <p>Age: ${job.min_age}–${job.max_age} | Pay: ${wageText}</p>
      <a href="${job.url}" class="view-job-btn">View Job</a>
    `;
    container.appendChild(div);
  });
}

// Filter & Clear button listeners
const applyFilterBtn = document.getElementById("apply-filter");
if (applyFilterBtn) {
  applyFilterBtn.addEventListener("click", () => {
    const ageVal = document.getElementById("filter-age")?.value;
    const age = ageVal ? parseInt(ageVal, 10) : null;

    const location = document.getElementById("filter-location")?.value.trim() || "";

    const wageVal = document.getElementById("filter-wage")?.value;
    const minWage = wageVal ? parseFloat(wageVal) : null;

    const keyword = document.getElementById("filter-keyword")?.value.trim() || "";

    const filtered = cachedJobs.filter((job) =>
      matchesFilter(job, age, location, minWage, keyword)
    );
    renderJobs(filtered);
  });
}

const clearFiltersBtn = document.getElementById("clear-filters");
if (clearFiltersBtn) {
  clearFiltersBtn.addEventListener("click", () => {
    if (document.getElementById("filter-age")) document.getElementById("filter-age").value = "";
    if (document.getElementById("filter-location")) document.getElementById("filter-location").value = "";
    if (document.getElementById("filter-wage")) document.getElementById("filter-wage").value = "";
    if (document.getElementById("filter-keyword")) document.getElementById("filter-keyword").value = "";
    renderJobs(cachedJobs);
  });
}

// Initial load
document.addEventListener("DOMContentLoaded", loadAllHtmlJobs);
