# JobTeens

JobTeens is a teen-friendly job board built with HTML, SCSS, and JavaScript.  
It helps young people aged 13–17 (and up to 25 for neurodivergent applicants) find local or remote part-time work that matches their age, location, and legal working limits.

---

## Overview

JobTeens is designed to be a safe, accessible, legally-compliant platform for UK teens seeking part-time work.  
It filters jobs by:

- Age category (13, 14, 15, 16, 17, 18–25 ND)
- Location (postcode, city, radius)
- Minimum wage (£) and keywords/tags
- Legal restrictions (school-age worker rules, council permits, young worker protections)

Rather than rendering listings from a single JSON file, each job is published as a standalone, employer-customized HTML page hosted on either our main job subdomain or a dedicated employer workspace.

---

## Features

- Age-filtered job listings  
- Location-based search & minimum wage filtering  
- Custom HTML job pages tailored to each employer's branding and description  
- Dedicated employer workspace subdomains (`{workspace-name}.jobteens.co.uk`)  
- Discord bot integration powered by `jobs.json`  
- Legal compliance for UK youth employment  
- Optional neurodivergent support (up to age 25)  
- PWA support with offline fallback  

---

## Tech Stack

| Component | Description |
|-----------|-------------|
| HTML / SCSS | Core pages, job templates, and modular styling |
| JavaScript | Client-side filtering, PWA Service Worker, and UI logic |
| Subdomain Hosting | Multi-tenant routing for `jobs.jobteens.co.uk` and `{workspace-name}.jobteens.co.uk` |
| JSON (`jobs.json`) | Lightweight data feed used exclusively by the JobTeens Discord bot |
| Postcodes.io / Maps API | Optional location lookup |

---

## Project Structure

    jobteens/
    ├── index.html                           # Main job board (jobteens.co.uk)
    ├── offline.html                         # Custom PWA offline fallback page
    ├── manifest.json                        # PWA web app manifest
    ├── sw.js                                # Service Worker
    │
    ├── templates/
    │   └── job-template.html                # Base HTML template customized per employer
    │
    ├── jobs/                                # Hosted on jobs.jobteens.co.uk (separate repo)
    │   └── {employer}/
    │       └── {job-number}/
    │           └── index.html               # Employer-customized HTML job page
    │
    ├── workspaces/                          # Paid tier: {workspace-name}.jobteens.co.uk (separate private repo)
    │   └── {workspace-name}/
    │       ├── index.html                   # Dedicated employer careers hub
    │       └── {job-number}/
    │           └── index.html               # Job page inside employer's workspace
    │
    ├── bot/
    │   └── jobs.json                        # Job index used strictly by the Discord bot
    │
    └── assets/
        ├── css/
        ├── js/
        └── img/
            ├── jobteens-logo.png
            └── icons/
                ├── icon-192.png
                └── icon-512.png

---

## How It Works

### 1. Jobs built from an HTML template

Instead of Markdown files, each job starts from `templates/job-template.html`. The template is customized to the employer's desire to display the exact role details, branding, and job description.

### 2. Hosted on `jobs.jobteens.co.uk` or a Dedicated Workspace

- **Standard Listings (`jobs.jobteens.co.uk/{employer}/{job-number}`):** Finalized HTML job pages are hosted under the `jobs` subdomain organized by employer slug and job number.
- **Dedicated Employer Workspaces (`{workspace-name}.jobteens.co.uk`):** Employers can apply for a dedicated workspace at an extended cost to host all of their custom HTML job pages under their own branded subdomain.

### 3. `jobs.json` powers the Discord Bot

`jobs.json` is used **exclusively by the JobTeens Discord bot** (not the main website frontend) to read new listing metadata and post automated job alerts with direct links to `jobs.jobteens.co.uk` or `{workspace-name}.jobteens.co.uk`.

---

## Roadmap

- [ ] Age verification UI
- [x] Login Page
- [x] Location selector (postcode to area)   
- [ ] Employer dashboard & workspace application flow  
- [ ] Accessibility mode for neurodivergent applicants  

---

## Contributing

Contributions are welcome, especially around accessibility, legal compliance, and UI improvements. Please open issues or pull requests with clear descriptions and tests where applicable.

---

## Contact

Created by Denis Kuizinas  
GitHub: https://github.com/d08689390-byte
Email: buisness.enquires@jobteens.co.uk
