// Clicking the icon opens the report page for the current tab. Everything else happens there.
chrome.action.onClicked.addListener(tab => {
  const url = /^https?:/.test(tab.url || '') ? tab.url : '';
  chrome.tabs.create({ url: `report.html#${encodeURIComponent(url)}`, index: tab.index + 1 });
});
