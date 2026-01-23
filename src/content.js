console.log("starting logic");

let backendUrl = ''; // Variable to store the backend URL

// Load backend URL from storage
chrome.storage.local.get(['nowicBackendUrl'], (result) => {
  if (result.nowicBackendUrl) {
    backendUrl = result.nowicBackendUrl;
    // After loading URL, initialize if not already done
    if (!initialized) {
        initialize();
    }
  }
});

function injectCSS(css) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
}

// Function to apply category visibility
const applyCategoryVisibility = (categoryStates) => {
  // Remove all existing dots and tooltips
  document.querySelectorAll('.nowic-zero-container').forEach(container => container.remove());
  document.querySelectorAll('.nowic-tooltip').forEach(tooltip => tooltip.remove());

  // Clear the linksToPoll queue to avoid duplicate processing
  linksToPoll = [];

  // Re-process all links on the page
  const allLinks = document.querySelectorAll('a');
  enqueueLinks(allLinks);
  processLinkQueue(categoryStates); // Pass categoryStates
};

// Listen for messages from the popup script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'updateCategoryVisibility') {
    applyCategoryVisibility(request.categoryStates);
  }
});

let sitesData = {};
let linksToPoll = [];
let categoryColors = {};

async function fetchCategoryColors() {
  if (!backendUrl) {
    console.warn("Backend URL not set. Cannot fetch category colors.");
    return;
  }
  try {
    const response = await fetch(`${backendUrl}/api/categories`);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    for (const categoryName in data) {
      if (data.hasOwnProperty(categoryName)) {
        categoryColors[categoryName] = data[categoryName][0];
      }
    }
  } catch (error) {
    console.error("Error fetching category colors:", error);
  }
}

async function fetchSitesData(urls) {
  if (!backendUrl) {
    console.warn("Backend URL not set. Cannot fetch sites data.");
    return;
  }
  try {
    const response = await fetch(`${backendUrl}/api/sites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(urls)
    });
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    sitesData = await response.json();
    console.log("Fetched sites data:", sitesData);
  } catch (error) {
    console.error("Error fetching sites data:", error);
  }
}

// Function to update tooltip position
function updateTooltipPosition(dot, tooltip, color) {
  const dotRect = dot.getBoundingClientRect();
  const tooltipRect = tooltip.getBoundingClientRect();

  let top = dotRect.top + (dotRect.height / 2) - (tooltipRect.height / 2); // Center vertically relative to dot
  let left = dotRect.right + 5; // Position to the right of the dot, with a small offset

  let arrowDirection = 'left'; // Default arrow direction

  // Adjust if off-screen to the top
  if (top < 0) {
    top = 0;
  }

  // Adjust if off-screen to the bottom
  if (top + tooltipRect.height > window.innerHeight) {
    top = window.innerHeight - tooltipRect.height;
  }

  // Adjust if off-screen to the right (if there's not enough space, try left)
  if (left + tooltipRect.width > window.innerWidth) {
    left = dotRect.left - tooltipRect.width - 5; // Position to the left of the dot
    arrowDirection = 'right';
  }

  // If still off-screen to the left, reset to right and adjust
  if (left < 0) {
    left = dotRect.right + 5;
    arrowDirection = 'left';
  }

  tooltip.style.top = `${top}px`;
  tooltip.style.left = `${left}px`;
  tooltip.style.setProperty('--arrow-direction', arrowDirection);
  tooltip.style.setProperty('--tooltip-color', color); // Set CSS variable for arrow color
}

async function processLink(link, categoryStates) {
  const href = link.href;
  try {
    if (sitesData[href] && Array.isArray(sitesData[href]) && sitesData[href].length > 2) {
      const category = sitesData[href][0];
      const description = sitesData[href][1];
      const type = sitesData[href][2];
      const color = categoryColors[category] || "#747474";
      const state = categoryStates[category] || 0; // Default to 0 (visible)

      // Remove all existing dots and tooltips for this link before re-processing
      link.querySelectorAll('.nowic-zero-container').forEach(container => container.remove());
      document.querySelectorAll('.nowic-tooltip').forEach(tooltip => {
        if (tooltip.dataset.linkHref === href) { // Only remove tooltips associated with this link
          tooltip.remove();
        }
      });

      // Reset link styles before applying new ones
      // Reset link styles before applying new ones
      link.style.visibility = '';
      link.style.pointerEvents = '';
      link.classList.remove('nowic-invisible-non-clickable-link');
      // Also remove parent hiding if it was applied
      removeParentHiding(link);

      // Ensure dot is visible if state is 0
      const existingDotContainer = link.querySelector('.nowic-zero-container');
      if (existingDotContainer) {
        existingDotContainer.classList.remove('nowic-dot-hidden');
      }

      if (state === 0) { // Visible
        // Create zero-height/width container div
        let zeroContainer = document.createElement('div');
        zeroContainer.classList.add('nowic-zero-container');
        link.appendChild(zeroContainer); // Append the container to the link

        // Create dot element (span)
        let dot = document.createElement('span');
        dot.classList.add('nowic-dot');
        dot.innerHTML = "•";
        dot.style.color = color; // Set dot color
        zeroContainer.appendChild(dot); // Append the dot inside the container

        // Create tooltip element
        let tooltip = document.createElement('div');
        tooltip.classList.add('nowic-tooltip');
        tooltip.innerHTML = `<strong>${category}</strong>`; // Show only category
        tooltip.style.backgroundColor = color; // Set tooltip background color
        document.body.appendChild(tooltip); // Append to body once

        let isHoveringLink = false;
        let isHoveringTooltip = false;
        let hideTooltipTimeout;

        // Helper function to make URLs in text clickable
        const makeLinksClickable = (text) => {
          const urlRegex = /(https?:\/\/[^\s]+)/g;
          return text.replace(urlRegex, (url) => `<a href="${url}" target="_blank" style="color: white; text-decoration: underline;">${url}</a>`);
        };

        const showTooltip = (url, expand = false) => {
          clearTimeout(hideTooltipTimeout);
          if (expand) {
            const clickableDescription = makeLinksClickable(description);
            tooltip.innerHTML = `<strong>${category}</strong><br>[${type}]<br><span class="nowic-tooltip-url">${url}</span><br><br>${clickableDescription}`; // Show category and description with clickable links
            tooltip.classList.add('expanded');
          } else {
            tooltip.innerHTML = `<strong>${category}</strong>`; // Show only category
            tooltip.classList.remove('expanded');
          }
          updateTooltipPosition(dot, tooltip, color); // Pass color to updateTooltipPosition
          tooltip.style.opacity = '1';
          tooltip.style.pointerEvents = 'auto';
        };

        const hideTooltip = () => {
          hideTooltipTimeout = setTimeout(() => {
            if (!isHoveringLink && !isHoveringTooltip) {
              tooltip.style.opacity = '0';
              tooltip.style.pointerEvents = 'none';
              tooltip.textContent = category; // Revert to only category
              tooltip.classList.remove('expanded'); // Ensure expanded class is removed when hidden
            }
          }, 100); // Small delay to allow moving between link and tooltip
        };

        // Add event listeners to the link for hover
        link.addEventListener('mouseenter', () => {
          isHoveringLink = true;
          showTooltip(href, false); // Show only category when hovering link
        });

        link.addEventListener('mouseleave', () => {
          isHoveringLink = false;
          hideTooltip();
        });

        // Add event listeners to the dot for hover (considered part of the link for tooltip purposes)
        dot.addEventListener('mouseenter', () => {
          isHoveringLink = true;
          showTooltip(href, false);
        });

        dot.addEventListener('mouseleave', () => {
          isHoveringLink = false;
          hideTooltip();
        });

        // Add event listeners to the tooltip for hover
        tooltip.addEventListener('mouseenter', () => {
          isHoveringTooltip = true;
          showTooltip(href, true); // Show full description when hovering tooltip
        });

        tooltip.addEventListener('mouseleave', () => {
          isHoveringTooltip = false;
          hideTooltip();
        });
      } else if (state === 1) { // Hidden (only hide the dot)
        // Ensure the dot container exists before trying to hide it
        const dotContainer = link.querySelector('.nowic-zero-container');
        if (dotContainer) {
          dotContainer.classList.add('nowic-dot-hidden');
        }
      } else if (state === 2) { // Invisible and Non-clickable
        // Ensure dot is hidden if state is 2
        const dotContainer = link.querySelector('.nowic-zero-container');
        if (dotContainer) {
          dotContainer.classList.add('nowic-dot-hidden');
        }
        link.classList.add('nowic-invisible-non-clickable-link');

        // Check if the current domain is a common search engine
        if (isCommonSearchEngineDomain()) {
          hideParentArticleSectionLi(link);
        }
      }
    }
  } catch (e) {
    console.error("Error processing link:", href, e);
  }
}

// Helper function to check if the current domain is a common search engine
function isCommonSearchEngineDomain() {
  const hostname = window.location.hostname;
  const searchEngineRegex = /^(www\.)?(google|bing|yahoo|duckduckgo)\..+$/;

  return searchEngineRegex.test(hostname);
}

// Helper function to hide the first parent article, section, or li
function hideParentArticleSectionLi(element) {
  let parent = element.parentElement;
  while (parent) {
    if (parent.tagName === 'ARTICLE' || parent.tagName === 'SECTION' || parent.tagName === 'LI') {
      parent.style.display = 'none';
      parent.classList.add('nowic-hidden-parent'); // Add a class to easily identify and revert
      break;
    }
    parent = parent.parentElement;
  }
}

// Helper function to remove parent hiding when a link is re-processed to be visible
function removeParentHiding(element) {
  let parent = element.parentElement;
  while (parent) {
    if (parent.classList.contains('nowic-hidden-parent')) {
      parent.style.display = ''; // Revert display style
      parent.classList.remove('nowic-hidden-parent');
      break;
    }
    parent = parent.parentElement;
  }
}

async function processLinks(links, categoryStates) {
  console.log("processLinks:", links, "categoryStates:", categoryStates);
  for (const link of links) {
    await processLink(link, categoryStates);
  }
}

function enqueueLinks(links) {
  for (const link of links) {
    if (!linksToPoll.includes(link)) {
      linksToPoll.push(link);
    }
  }
}

async function processLinkQueue(categoryStates = {}) { // Default to empty object
  if (linksToPoll.length >= 1) {
    const urls = linksToPoll.map(link => link.href);
    const currentLinks = [...linksToPoll];
    linksToPoll = [];

    await fetchSitesData(urls);
    await processLinks(currentLinks, categoryStates);
  }

  setTimeout(() => processLinkQueue(categoryStates), 500);
}

// Inject CSS
const css = `
[data-tooltip] {
  position: relative;
  cursor: pointer;
}

/* Zero-height/width container for the dot */
.nowic-zero-container {
    position: absolute;
    width: 0;
    height: 0;
    overflow: visible;
    display: inline-block; /* To not break the flow of the link text */
    vertical-align: middle; /* To align with the text baseline */
}

/* Dot styling */
.nowic-dot {
  position: absolute; /* Position relative to .nowic-zero-container */
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%); /* Center the dot */
  color: var(--tooltip-color);
  font-size: 40pt;
  display: flex;
  align-items: center;
  justify-content: center;
  text-shadow: 1px 1px 0px white, -1px -1px white, 1px -1px white, -1px 1px white !important;
  cursor: pointer;
  z-index: 2147483647; /* Always on top */
}

/* Tooltip styling */
.nowic-tooltip {
  position: fixed; /* Always on top relative to viewport */
  text-transform: none;
  font-size: .9em;
  line-height: 1;
  padding: 6px 10px;
  border-radius: 5px;
  background: var(--tooltip-color);
  color: #FFFFFF; /* White text */
  text-align: center;
  min-width: 3em;
  max-width: 20em; /* Initial max-width for category only */
  white-space: pre-wrap; /* Allow text to wrap and preserve whitespace */
  z-index: 2147483647; /* Always on top */
  box-sizing: border-box; /* Universal styling */
  pointer-events: none; /* Allow interaction with elements behind the tooltip */
  opacity: 0; /* Hidden by default */
  transition: 0.15s ease-in-out; /* Smooth transition for showing/hiding and resizing */
  text-align: left; /* Align text to the left for better readability with multiple lines */
  word-break: break-word; /* Break long words to prevent overflow */
}

.nowic-tooltip.expanded {
  max-width: 25em; /* Expanded max-width */
  /* Remove max-height to allow content to dictate height */
  overflow-y: unset; /* Disable vertical scrolling */
}

.nowic-tooltip strong {
  display: block; /* Ensure strong tag takes its own line */
  margin-bottom: 2px; /* Small margin between category and description */
}

.nowic-tooltip-url {
  color: #CCCCCC; /* White text for the URL */
  text-decoration: none; /* No underline for the URL */
  display: block; /* Ensure URL takes its own line */
  margin-bottom: 2px; /* Small margin below the URL */
}

/* Styles for hidden dot */
.nowic-dot-hidden {
  display: none !important;
}

/* Styles for invisible and non-clickable links */
.nowic-invisible-non-clickable-link {
  display: none !important;
  width: 0 !important;
  height: 0 !important;
  overflow: hidden !important;
}
`;
injectCSS(css);

let initialized = false;

// Initial processing of existing links
async function initialize() {
  if (initialized || !backendUrl) {
      return;
  }
  initialized = true;
  await fetchCategoryColors();
  const initialLinks = document.querySelectorAll('a');
  enqueueLinks(initialLinks);
  if (chrome.runtime && chrome.runtime.id) {
    chrome.storage.local.get(['categoryStates'], (result) => {
      const categoryStates = result.categoryStates || {};
      processLinkQueue(categoryStates);
      applyCategoryVisibility(categoryStates); // Also apply initial visibility
    });
  } else {
    console.warn("Extension context invalidated during initialize. Cannot retrieve category states.");
  }
}

// Observe DOM changes
const observer = new MutationObserver(mutations => {
  mutations.forEach(mutation => {
    for (const node of mutation.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'A') {
          enqueueLinks([node]);
        } else {
          const newLinks = node.querySelectorAll('a');
          enqueueLinks(newLinks);
        }
      }
    }
  });
});

observer.observe(document.body, {
  childList: true,
  subtree: true
});

// Call initialize after a short delay to ensure backendUrl is loaded
setTimeout(initialize, 500);
