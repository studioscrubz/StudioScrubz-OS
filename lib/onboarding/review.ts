export const onboardingReview = [
  {
    title: "Employee work policies",
    version: "1.0",
    topics: [
      { title: "Attendance and timekeeping", text: "Review your schedule and tell your supervisor as soon as you expect to be late or absent. Record all work, required training, and required travel between assigned sites. Promptly report missed punches, missed breaks, or incorrect time. If you’re waiting for OS access, ask your supervisor to record your actual hours." },
      { title: "Uniform and appearance", text: "Confirm site dress requirements with your supervisor. Arrive in clean workwear and footwear appropriate for the site. Follow any client requirements for plain or unbranded clothing." },
      { title: "Client privacy and access", text: "Use keys, codes, and building instructions only for the assigned visit. Keep them out of texts, personal notes, and photos. Take authorized work photos through the assigned job in OS. Keep people, documents, screens, valuables, and access details out of the frame. Return keys and secure the site as directed." },
      { title: "Incident and damage reporting", text: "Stop work if there’s an injury, product exposure, damage, missing-item concern, or unsafe condition. Get emergency help if needed and tell your supervisor promptly. Use the approved incident channel to record what you saw, the time and location, and who was present. Direct follow-up to management. Contact an alternate manager if needed." },
    ],
  },
  {
    title: "Cleaning training and SOP",
    version: "1.0",
    topics: [
      { title: "Workplace safety", text: "During orientation, locate the exits, emergency contacts, and incident-reporting channel. Keep pathways clear, check equipment and cords before use, and place wet-floor signs in traffic areas before mopping. Stop and tell your supervisor if you encounter sharps, bodily fluids, unknown spills, or other hazards outside your training." },
      { title: "Chemical safety and PPE", text: "With your trainer, locate the label and Safety Data Sheet (SDS) for each assigned product. Review safe use, dilution, ventilation, contact time, required PPE, and exposure instructions. Practice selecting, putting on, and removing the required PPE. Use approved, labeled containers. Never mix cleaning products. Stop and ask your supervisor if a container is unlabeled or you cannot meet the product’s ventilation or PPE requirements." },
      { title: "Standard cleaning visit", text: "Confirm the property, unit, scope, supplies, and access instructions. Walk the space and flag existing damage and fragile items. Follow the job checklist, working from higher surfaces down. Separate bathroom cloths from kitchen and general-area cloths. Clean surfaces and fixtures in scope, finish floors, and disinfect where specified according to the label. Check each room for missed areas or hazards and escalate extra work for approval." },
      { title: "Job-site GPS and photos", text: "Practice opening the assigned job and finding the scope and checklist. The Crew Lead handles GPS setup when required and verifies arrival before starting. Take authorized before photos when requested and the required after photo through OS. At closeout, return keys, secure the site, collect supplies, and have the Crew Lead finish the end-job steps." },
      { title: "Time Clock and paid orientation", text: "Practice clocking in and out and reporting a time correction with your supervisor. Verify that actual training and work time are recorded. Ask your supervisor for your first-shift date, reporting location, dress or access instructions, and the name and phone number of the supervisor you’ll report to." },
    ],
  },
  {
    title: "StudioScrubz OS SOP",
    version: "1.0",
    topics: [
      { title: "Sign in and check your schedule", text: "After your login is set up, sign in at app.studioscrubz.com. Open Schedule to see confirmed shifts. If a shift or time looks wrong, contact your supervisor. Ask your supervisor to record your actual training time if access is still pending." },
      { title: "Open your assigned job", text: "Open Jobs and select your assignment. Before heading out, confirm the time, address, unit, scope, checklist, and any add-ons. Check the access instructions and ask your supervisor about missing or conflicting details." },
      { title: "Prepare, arrive, and start", text: "Record paid preparation and work time in Time Clock as your trainer shows you. In the job, complete Check Equipment when prompted. Report missing or unsafe equipment to your supervisor. The Crew Lead verifies arrival with GPS when required and starts the job. If a prompt blocks you, tell your lead or supervisor." },
      { title: "Complete and close the job", text: "Follow the assigned checklist and report exceptions to your lead. Use the job’s photo workflow for authorized photos and the required after photo. Keep people, personal information, and access codes out of the frame. The lead reviews the work and completes End Job." },
      { title: "Review your time and availability", text: "In Time Clock, record your actual end time and check your entries. Report missed punches, interrupted breaks, or incorrect time to your supervisor promptly. If you’ve opted into short-notice offers, set your availability to Active only when you want to receive them. Check Schedule after management confirms an offer you accepted." },
    ],
  },
] as const;
