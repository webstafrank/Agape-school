/**
 * Contact page copy. Phone, email, and address live in `site.contact`
 * (shared with the footer) — edit them there.
 *
 * DRAFT: hours and map location are placeholders. Replace them with the
 * school's real details and set `draft: false`.
 */

export const contact = {
  draft: true,
  title: "Contact us",
  lead: "We'd love to hear from you. Call, email, or visit — our office team will be happy to help.",
  /**
   * The call / email / visit cards. No visible heading: this names the
   * section for screen readers and in the site menu.
   */
  details: {
    id: "get-in-touch",
    heading: "Contact details",
  },
  hours: {
    id: "hours",
    heading: "Office hours",
    items: [
      { days: "Monday – Friday", time: "7:30 am – 5:00 pm" },
      { days: "Sundays", time: "2:00 pm – 5:00 pm" },
      { days: "Saturdays & public holidays", time: "Closed" },
    ],
  },
  map: {
    id: "find-us",
    heading: "Find us",
    /**
     * What Google Maps searches for. Use the school's name as listed on
     * Google Maps, a full address, or "latitude,longitude" (e.g. "-1.2921,36.8219").
     */
    query: "Sindo, Kenya",
    directionsLabel: "Get directions",
  },
  admissionsPrompt: {
    text: "Thinking about joining Agape?",
    linkLabel: "Send an admissions enquiry",
  },
};
