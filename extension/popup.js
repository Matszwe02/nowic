  document.addEventListener('DOMContentLoaded', () => {
  const backendUrlInput = document.getElementById('backendUrl');
  const saveBackendUrlButton = document.getElementById('saveBackendUrl');
  const reportButton = document.getElementById('reportButton');
  const reportDialog = document.getElementById('reportDialog');
  const cancelReport = document.getElementById('cancelReport');
  const submitReport = document.getElementById('submitReport');
  const reportUrlInput = document.getElementById('reportUrl');
  const reportCategorySelect = document.getElementById('reportCategory');
  const reportTextInput = document.getElementById('reportText');
  const reportTypeSelect = document.getElementById('reportType');
  const categoryDescriptionDiv = document.getElementById('categoryDescription');
  const statusId = document.getElementById('status');
  const reportStatusId = document.getElementById('report-status');

  // Frontend API Version - increment this on each frontend API update
  const FRONTEND_API_VERSION = 'v0.1.0'; 

  let backendUrl = ''; // Default to empty
  let categoriesData = {}; // To store fetched categories and their descriptions
  const categoryCheckboxesDiv = document.getElementById('categoryCheckboxes');

  // Load backend URL from storage
  chrome.storage.local.get(['nowicBackendUrl'], (result) => {
    if (result.nowicBackendUrl) {
      backendUrl = result.nowicBackendUrl;
      backendUrlInput.value = backendUrl;
      checkApiVersion();
    } else {
      statusId.innerHTML = "Please enter the backend URL and save it.";
    }
  });

  // Save backend URL to storage
  saveBackendUrlButton.addEventListener('click', () => {
    const url = backendUrlInput.value.trim();
    if (url) {
      chrome.storage.local.set({ nowicBackendUrl: url }, () => {
        backendUrl = url;
        statusId.innerHTML = "Backend URL saved!";
        checkApiVersion();
      });
    } else {
      statusId.innerHTML = "Backend URL cannot be empty.";
    }
  });


  // Function to send category states to content.js
  const sendMessageToContentScript = (categoryStates) => {
    // Check if the extension context is still valid
    if (chrome.runtime && chrome.runtime.id) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime.lastError) {
          console.error("Error querying tabs:", chrome.runtime.lastError.message);
          return;
        }
        if (tabs.length > 0 && tabs[0].id) {
          const tabId = tabs[0].id;
          chrome.tabs.sendMessage(tabId, {
            action: 'updateCategoryVisibility',
            categoryStates: categoryStates
          }).catch(error => {
            // Catch potential errors if the receiving end is still not ready or context invalidated
            console.error("Error sending message to content script:", error);
          });
        } else {
          console.warn("No active tab found or tab ID is invalid. Cannot send message to content script.");
        }
      });
    } else {
      console.warn("Extension context invalidated. Cannot send message to content script.");
    }
  };

  // Function to fetch categories and populate the dropdown and checkboxes
  const fetchCategories = async () => {
    if (!backendUrl) {
        statusId.innerHTML = "Backend URL is not set. Please set it.";
        return;
    }
    try {
      const response = await fetch(`${backendUrl}/api/categories`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status} - ${response.statusText}`);
      }
      const data = await response.json();
      categoriesData = data; // Store categories data

      // Clear existing options
      reportCategorySelect.innerHTML = '';
          categoryCheckboxesDiv.innerHTML = ''; // Clear existing checkboxes

          // Add a default "Select a category" option
          const defaultOption = document.createElement('option');
          defaultOption.value = '';
          defaultOption.textContent = 'Select a category';
          defaultOption.disabled = true;
          defaultOption.selected = true;
          reportCategorySelect.appendChild(defaultOption);

          // Get previously stored category states
          chrome.storage.local.get(['categoryStates'], (result) => {
            let categoryStates = result.categoryStates || {}; // Default to visible (0) if not set

            const getIconSrc = (state) => {
              switch (state) {
                case 1: return 'eye_closed.svg';
                case 2: return 'eye_crossed.svg';
                default: return 'icon.svg'; // State 0 (visible)
              }
            };

            for (const categoryKey in data) {
              // Ensure a state exists for each category, default to 0 (visible)
              if (categoryStates[categoryKey] === undefined) {
                categoryStates[categoryKey] = 0;
              }

              // Populate reportCategorySelect
              if (data[categoryKey][1].trim() != '') {
                const option = document.createElement('option');
                option.value = categoryKey;
                option.textContent = categoryKey.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()); // Format for display
                reportCategorySelect.appendChild(option);
              }

              // Create category item with eye icon
              const categoryItem = document.createElement('div');
              categoryItem.className = 'category-item';
              categoryItem.dataset.category = categoryKey;
              categoryItem.title = data[categoryKey][1].trim() || '';

              const icon = document.createElement('img');
              icon.className = 'category-icon';
              icon.src = getIconSrc(categoryStates[categoryKey]);
              icon.alt = categoryKey;

              const categoryName = document.createElement('span');
              categoryName.textContent = categoryKey.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

              categoryItem.appendChild(icon);
              categoryItem.appendChild(categoryName);
              categoryCheckboxesDiv.appendChild(categoryItem);

              categoryItem.addEventListener('click', () => {
                let currentState = categoryStates[categoryKey];
                let newState = (currentState + 1) % 3; // Cycle 0 -> 1 -> 2 -> 0

                categoryStates[categoryKey] = newState;
                icon.src = getIconSrc(newState);

                chrome.storage.local.set({ categoryStates: categoryStates }, () => {
                  sendMessageToContentScript(categoryStates);
                });
              });
            }
            // Send initial state to content.js
            sendMessageToContentScript(categoryStates);
          });

    } catch (error) {
      console.error('Error fetching categories:', error);
      statusId.innerHTML = "Failed to load categories.";
    }
  };

  // Function to check API version
  const checkApiVersion = async () => {
    if (!backendUrl) {
        statusId.innerHTML = "Backend URL is not set. Please set it.";
        return;
    }
    console.log('checkApiVersion function called.'); // Add this line
    try {
      const response = await fetch(`${backendUrl}/api/version`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const apiVersion = await response.text();
      console.log('Frontend API Version:', FRONTEND_API_VERSION);
      console.log('Backend API Version (fetched):', apiVersion);
      if (apiVersion !== FRONTEND_API_VERSION) {
        statusId.innerHTML = `App update suggested! Current API version: ${FRONTEND_API_VERSION}, Available: ${apiVersion}`;
      } else {
        statusId.innerHTML = ""; // Clear any previous status
        fetchCategories();
      }
    } catch (error) {
      console.error('Error checking API version:', error);
      statusId.innerHTML = "Failed to check API version.";
    }
  };

  // Event listener for category selection change
  reportCategorySelect.addEventListener('change', () => {
    const selectedCategory = reportCategorySelect.value;
    if (selectedCategory && categoriesData[selectedCategory]) {
      categoryDescriptionDiv.textContent = categoriesData[selectedCategory][1]; // Description is the second element
    } else {
      categoryDescriptionDiv.textContent = '';
    }
  });

  // Only call checkApiVersion if backendUrl is already set on load
  // Otherwise, it will be called after the user saves the URL
  if (backendUrl) {
    checkApiVersion();
  }
  console.log('Finished checkApiVersion()');

  reportButton.addEventListener('click', () => {
    if (!backendUrl) {
        statusId.innerHTML = "Backend URL is not set. Please set it.";
        return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs.length > 0) {
        reportUrlInput.value = tabs[0].url;
        reportDialog.style.display = 'flex';
        statusId.innerHTML = ""; // Clear status when opening dialog
      }
    });
  });

  cancelReport.addEventListener('click', () => {
    reportDialog.style.display = 'none';
  });

  submitReport.addEventListener('click', () => {
    const url = reportUrlInput.value;
    const category = reportCategorySelect.value;
    const text = reportTextInput.value;
    const type = reportTypeSelect.value;

    if (!backendUrl) {
        reportStatusId.innerHTML = "Backend URL is not set.";
        return;
    }

    fetch(`${backendUrl}/api/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url, category, text, type }),
    })
    .then(response => {
      if (response.ok) {
        reportDialog.style.display = 'none';
        reportTextInput.value = '';
        reportCategorySelect.value = '';
        reportTypeSelect.value = '';
        categoryDescriptionDiv.textContent = ''; // Clear description
        reportStatusId.innerHTML = "";
        window.close();
      } else {
        response.text().then(x => {
            reportStatusId.innerHTML = "Failed to send report: " + x;

        })
      }
    })
    .catch(error => {
      console.error('Error:', error);
    });
  });
});
