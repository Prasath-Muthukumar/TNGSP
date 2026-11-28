/* OTR v3 definitions: modules, sections, fields, rules, completion, fee and verification items. Exposes window.Schema.
   One place describes every form, so every page behaves the same and the dashboard can work out completion
   without opening the pages. All fields are optional; rules only check the format of what is filled in. */
window.Schema = (() => {
  "use strict";
  const THIS_YEAR = new Date().getFullYear();
  const todayIso = () => new Date().toISOString().slice(0, 10);
  const dmy = (iso) => (iso ? iso.split("-").reverse().join("-") : "");

  // ---------- rules: (value, values) -> message or null
  const R = {
    name: (v) => (/^[A-Za-z .'-]{2,100}$/.test(v) ? null : "Use letters, spaces and . ' - only."),
    certNo: (v) => (/^[A-Za-z0-9\-/ ]{4,30}$/.test(v) ? null : "Use 4-30 letters, digits, - or /."),
    past: (v) => (v <= todayIso() ? null : "The date cannot be in the future."),
    pin: (v) => (/^6\d{5}$/.test(v) ? null : "Enter a 6-digit Tamil Nadu PIN code starting with 6."),
    year: (v) => (Number(v) >= 1950 && Number(v) <= THIS_YEAR ? null : `Enter a year between 1950 and ${THIS_YEAR}.`),
    range: (a, b, msg) => (v) => (Number(v) >= a && Number(v) <= b ? null : msg),
    pattern: (re, msg) => (v) => (re.test(v) ? null : msg),
    after: (other, msg) => (v, vals) => (!vals[other] || v >= vals[other] ? null : msg)
  };

  const AUTHORITIES = ["Tahsildar", "Zonal Deputy Tahsildar", "RDO", "District Collector"];
  const COMMUNITIES = [
    { value: "OC", label: "OC" }, { value: "BC", label: "BC" }, { value: "BCM", label: "BCM" }, { value: "MBC_DNC", label: "MBC/DNC" },
    { value: "SC", label: "SC" }, { value: "SCA", label: "SCA" }, { value: "ST", label: "ST" }
  ];
  // Sample lists for the preview; the official lists will come from the server's lookup tables.
  const SUB_CASTES = {
    OC: ["Other"],
    BC: ["Agamudayar", "Kongu Vellalar", "Nadar, Shanar and Gramani", "Senaithalaivar", "Yadhava", "Other"],
    BCM: ["Ansar", "Dekkani Muslims", "Dudekula", "Labbais", "Mapilla", "Sheik", "Syed", "Other"],
    MBC_DNC: ["Ambalakarar", "Boyar", "Kallar", "Maravar", "Vanniakula Kshatriya", "Other"],
    SC: ["Adi Dravida", "Devendrakula Velalar", "Kuravan", "Paraiyan", "Other"],
    SCA: ["Adi Andhra", "Arunthathiyar", "Chakkiliyan", "Madari", "Madiga", "Pagadai", "Thoti"],
    ST: ["Irular", "Kattunayakan", "Kurumans", "Malayali", "Toda", "Other"]
  };
  const STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand",
    "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim",
    "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"];
  /** PIN code: 6 digits; a Tamil Nadu PIN starts with 6. */
  const pinFor = (prefix) => (v, all) => (all[`${prefix}State`] === "Tamil Nadu"
    ? (/^6\d{5}$/.test(v) ? null : "Enter a 6-digit Tamil Nadu PIN code starting with 6.")
    : (/^[1-9]\d{5}$/.test(v) ? null : "Enter a 6-digit PIN code."));
  // Tamil Nadu districts (taluks are free text until a taluk master is available from the server)
  const TN_DISTRICTS = ["Ariyalur", "Chengalpattu", "Chennai", "Coimbatore", "Cuddalore", "Dharmapuri", "Dindigul", "Erode", "Kallakurichi", "Kancheepuram",
    "Kanniyakumari", "Karur", "Krishnagiri", "Madurai", "Mayiladuthurai", "Nagapattinam", "Namakkal", "Nilgiris", "Perambalur", "Pudukkottai",
    "Ramanathapuram", "Ranipet", "Salem", "Sivaganga", "Tenkasi", "Thanjavur", "Theni", "Thoothukudi", "Tiruchirappalli", "Tirunelveli",
    "Tirupathur", "Tiruppur", "Tiruvallur", "Tiruvannamalai", "Tiruvarur", "Vellore", "Viluppuram", "Virudhunagar"];
  /** The address parts, in the order shown: [part, label, max, span, e-KYC key]. */
  const ADDRESS = [
    ["House", "Door number", 50, 1, "house"], ["Street", "Street / locality", 150, 1, "street"], ["Landmark", "Landmark", 150, 2, "landmark"],
    ["Vtc", "Area / village / town", 100, 1, "vtc"], ["Taluk", "Taluk", 100, 1, "taluk"], ["State", "State", 0, 1, "state"],
    ["District", "District", 0, 1, "district"], ["DistrictOther", "District", 100, 1, "district"], ["Pin", "PIN code", 6, 1, "pin"]
  ];
  const inTN = (prefix) => (v) => v[`${prefix}State`] === "Tamil Nadu";
  const addressFields = (prefix, col) => ADDRESS.map(([part, label, max, span]) => {
    if (part === "State") return { name: `${prefix}State`, label, type: "select", options: STATES, default: "Tamil Nadu", col };
    if (part === "District") return { name: `${prefix}District`, label, type: "select", options: TN_DISTRICTS, when: inTN(prefix), col };
    if (part === "DistrictOther") return { name: `${prefix}DistrictOther`, label, type: "text", max, when: (v) => !inTN(prefix)(v), col };
    if (part === "Pin") return { name: `${prefix}Pin`, label, type: "digits", max: 6, rules: [pinFor(prefix)], col };
    return { name: `${prefix}${part}`, label, type: "text", max, span, col };
  });
  const communityOf = (s) => valuesOf(s, "caste").community;

  const VERIFY_CHOICE = [
    { value: "esevai", label: "Verify with e-Sevai", icon: "bi-shield-check" },
    { value: "upload", label: "Upload manually", icon: "bi-cloud-arrow-up" }
  ];

  /** Certificate details, then verify them with e-Sevai or upload the certificate. `p` prefixes the field names. */
  function certificate(p, docLabel, { when = () => true, place = true, esevai = true, authority = "select" } = {}) {
    const fields = [
      { name: `${p}CertNo`, label: "Certificate number", type: "text", max: 30, rules: [R.certNo], when },
      { name: `${p}IssueDate`, label: "Issue date", type: "date", rules: [R.past], when }
    ];
    if (place) fields.push({ name: `${p}Place`, label: "Place of issue", type: "text", max: 100, placeholder: "e.g. Mylapore", when });
    fields.push(authority === "select"
      ? { name: `${p}IssuedBy`, label: "Issued by", type: "select", options: AUTHORITIES, when }
      : { name: `${p}IssuedBy`, label: "Issued by", type: "text", max: 150, placeholder: authority, when });
    if (esevai) {
      fields.push(
        { name: `${p}Verify`, label: "How do you want to verify it?", type: "seg", options: VERIFY_CHOICE, default: "esevai", span: 4, when },
        { name: `${p}Esevai`, label: docLabel, type: "esevai", check: `${p}CertNo`, resetOn: [`${p}CertNo`, `${p}IssueDate`, `${p}Place`, `${p}IssuedBy`], span: 4, when: (v, s) => when(v, s) && v[`${p}Verify`] === "esevai" },
        { name: `${p}File`, label: docLabel, type: "upload", kind: "pdf", span: 4, when: (v, s) => when(v, s) && v[`${p}Verify`] === "upload" }
      );
    } else {
      fields.push({ name: `${p}File`, label: docLabel, type: "upload", kind: "pdf", span: 4, when });
    }
    return fields;
  }
  /** A special category: "Does this apply to you?" Yes / No, then its fields. A declaration is not a verified claim. */
  const on = (v) => v.on === true;
  function category(key, title, desc, icon, fields) {
    return { key, module: "employment", title, desc, icon, optional: true, toggle: true,
      fields: [{ name: "on", label: "Does this apply to you?", type: "yesno", span: 4 }, ...fields.map((f) => ({ ...f, when: f.when ? (v, s) => on(v) && f.when(v, s) : on }))] };
  }

  /**
   * Two titled columns for a section or list: `second(f)` is true for the fields of the right column; the
   * "Does this apply to you?" question stays above both columns; group headings give way to the column titles.
   */
  function twoCols(def, titles, second) {
    return { ...def, columns: titles,
      fields: def.fields.filter((f) => f.type !== "heading").map((f) => ({ ...f, col: f.name === "on" ? 0 : second(f) ? 2 : 1 })) };
  }
  const certPart = (p) => (f) => f.name && f.name.startsWith(p);
  const verifyPart = (p) => (f) => [`${p}Verify`, `${p}Esevai`, `${p}File`].includes(f.name);
  /** Aadhaar address as address parts. */
  function aadhaarParts(s) {
    const a = s.ekyc.address;
    return { House: a.house, Street: a.street, Landmark: a.landmark, Vtc: a.vtc, Taluk: a.taluk, Pin: a.pin,
      State: STATES.includes(a.state) ? a.state : "Tamil Nadu",
      District: TN_DISTRICTS.includes(a.district) ? a.district : "", DistrictOther: TN_DISTRICTS.includes(a.district) ? "" : a.district };
  }
  const prefixed = (prefix, parts) => Object.fromEntries(ADDRESS.map(([part]) => [`${prefix}${part}`, parts[part] || ""]));

  // ---------- sections (each is edited and saved on its own)
  const SECTIONS = {
    personal: {
      module: "personal", title: "Personal information", icon: "bi-person",
      desc: "Your name as you use it, and your family details.",
      fields: [
        { name: "fullName", label: "Full name", type: "upper", max: 100, rules: [R.name], placeholder: "With initials expanded" },
        { name: "fatherName", label: "Father's name", type: "upper", max: 100, rules: [R.name], default: (s) => (s.ekyc.fatherName || "").toUpperCase(),
          hint: "From your Aadhaar (C/O) when it names your father." },
        { name: "motherName", label: "Mother's name", type: "upper", max: 100, rules: [R.name] },
        { name: "maritalStatus", label: "Marital status", type: "select", options: [{ value: "UNM", label: "Unmarried" }, { value: "MAR", label: "Married" }, { value: "WID", label: "Widow" }, { value: "DIV", label: "Divorced" }] },
        { name: "nationality", label: "Nationality", type: "select", options: ["Indian"], default: "Indian" }
      ]
    },
    address: {
      module: "address", title: "Permanent address", icon: "bi-house-door",
      desc: "Your permanent home address.",
      sameAs: { field: "permSameAadhaar", label: "Same as my Aadhaar address", note: "Copied from your Aadhaar address. Untick the box to edit it.",
        copy: (s) => prefixed("perm", aadhaarParts(s)) },
      fields: [{ name: "permSameAadhaar", label: "Same as my Aadhaar address", type: "check", hidden: true }, ...addressFields("perm", 1)]
    },
    commAddress: {
      module: "address", title: "Communication address", icon: "bi-mailbox",
      desc: "Where letters should reach you.",
      sameAs: { field: "commSamePerm", label: "Same as permanent address", note: "Same as your permanent address. Untick the box to edit it.",
        copy: (s) => { const p = valuesOf(s, "address"); return Object.fromEntries(ADDRESS.map(([part]) => [`comm${part}`, p[`perm${part}`] || ""])); } },
      fields: [{ name: "commSamePerm", label: "Same as permanent address", type: "check", hidden: true }, ...addressFields("comm", 2)]
    },
    caste: {
      module: "social", title: "Religion, community & certificate", icon: "bi-people",
      desc: "Your religion, community and sub-caste, along with your community certificate details.",
      fields: [
        { name: "religion", label: "Religion", type: "select", options: ["Hindu", "Christian", "Muslim", "Sikh", "Buddhist", "Jain", "Other"], span: 2 },
        { name: "community", label: "Community", type: "select", options: COMMUNITIES, span: 2 },
        { name: "subCaste", label: "Sub-caste", type: "select", optionsFrom: "community", options: (v) => SUB_CASTES[v.community] || [], emptyText: "Choose the community first", span: 2 },
        { name: "subCasteOther", label: "Sub-caste name", type: "upper", max: 100, when: (v) => v.subCaste === "Other", placeholder: "As in the certificate", span: 2 },
        ...certificate("comm", "Community certificate", { when: (v) => Boolean(v.community) })
      ]
    },
    nativity: {
      module: "social", title: "Nativity certificate", icon: "bi-house-check",
      desc: "Your nativity certificate details and document issued by the Revenue Department of Tamil Nadu.",
      fields: [
        ...certificate("nat", "Nativity certificate")
      ]
    },
    identity: twoCols({
      module: "employment", title: "Identification & income details", icon: "bi-person-lines-fill",
      desc: "Two visible identification marks, and your family's annual income with its certificate.",
      fields: [
        { name: "idMark1", label: "Identification mark 1", type: "text", max: 150, span: 2, placeholder: "e.g. A mole on the right cheek" },
        { name: "idMark2", label: "Identification mark 2", type: "text", max: 150, span: 2, placeholder: "e.g. A scar on the left forearm" },
        { type: "heading", label: "Family annual income" },
        { name: "income", label: "Annual income (₹)", type: "digits", max: 10, placeholder: "e.g. 250000", money: true },
        ...certificate("income", "Income certificate")
      ]
    }, ["Identification marks", "Family annual income"], (f) => f.name === "income" || certPart("income")(f)),
    pstm: twoCols(category("pstm", "Persons Studied in Tamil Medium (PSTM)", "You studied in Tamil medium up to the required qualification.", "bi-translate", [
      { name: "upto", label: "Studied in Tamil up to", type: "select", options: ["SSLC", "HSC", "Diploma", "UG Degree", "PG Degree"] },
      { name: "institution", label: "Institution", type: "text", max: 150, span: 2 },
      ...certificate("pstm", "PSTM certificate", { esevai: false, place: false, authority: "Head of the institution" })
    ]), ["Tamil medium study", "PSTM certificate"], certPart("pstm")),
    exsm: twoCols(category("exsm", "Ex-serviceman", "You served in the Indian Armed Forces.", "bi-shield", [
      { name: "serviceNo", label: "Service number", type: "text", max: 30, rules: [R.certNo] },
      { name: "branch", label: "Branch", type: "select", options: ["Army", "Navy", "Air Force"] },
      { name: "from", label: "Date of enrolment", type: "date", rules: [R.past] },
      { name: "to", label: "Date of discharge", type: "date", rules: [R.past, R.after("from", "This date must be after the date of enrolment.")], when: (v) => !v.current },
      { name: "period", label: "Period of service", type: "period", from: "from", to: "to" },
      { name: "file", label: "Discharge / service certificate", type: "upload", kind: "pdf", span: 4 }
    ]), ["Service details", "Discharge certificate"], (f) => f.name === "file"),
    widow: {
      ...twoCols(category("widow", "Destitute widow", "For women applicants with a destitute widow certificate.", "bi-person-heart", [
        ...certificate("widow", "Destitute widow certificate")
      ]), ["Certificate details", "Verification"], verifyPart("widow")),
      // Only for women: the gender comes from Aadhaar and cannot be changed here.
      eligible: (s) => s.ekyc.gender === "F",
      notEligible: "Not applicable: this category is only for women applicants (your gender as per Aadhaar is {gender})."
    },
    pwbd: twoCols(category("pwbd", "Person with Benchmark Disability (PwBD)", "A disability of 40% or more, certified by a medical board.", "bi-universal-access", [
      { name: "type", label: "Disability category", type: "select", options: ["Locomotor disability", "Low vision", "Blindness", "Hearing impairment", "Speech and language disability", "Intellectual disability", "Multiple disabilities", "Other"] },
      { name: "percent", label: "Disability (%)", type: "digits", max: 3, placeholder: "40-100", rules: [R.range(40, 100, "Enter a value from 40 to 100.")] },
      { name: "udid", label: "UDID number", type: "text", max: 18, placeholder: "18 characters", rules: [R.pattern(/^[A-Za-z0-9]{18}$/, "The UDID number has 18 letters and digits.")] },
      { name: "board", label: "Medical board", type: "text", max: 150, placeholder: "e.g. District Medical Board, Chennai" },
      { name: "pwbdCertNo", label: "Certificate number", type: "text", max: 30, rules: [R.certNo] },
      { name: "pwbdIssueDate", label: "Issue date", type: "date", rules: [R.past] },
      { name: "validUntil", label: "Valid until (if applicable)", type: "date", max: "", rules: [R.after("pwbdIssueDate", "This date must be after the issue date.")] },
      { name: "pwbdFile", label: "Disability certificate", type: "upload", kind: "pdf", span: 4 }
    ]), ["Disability details", "Disability certificate"], certPart("pwbd")),
    ncc: twoCols(category("ncc", "NCC", "You hold an NCC certificate.", "bi-award", [
      { name: "cert", label: "Certificate", type: "pills", options: ["A", "B", "C"] },
      { name: "certNo", label: "Certificate number", type: "text", max: 30, rules: [R.certNo] },
      { name: "issuedBy", label: "Issuing authority", type: "text", max: 150, placeholder: "e.g. NCC Directorate, Tamil Nadu" },
      { name: "year", label: "Year of passing", type: "digits", max: 4, rules: [R.year] },
      { name: "unit", label: "Unit", type: "text", max: 100, span: 2 },
      { name: "file", label: "NCC certificate", type: "upload", kind: "pdf", span: 4 }
    ]), ["NCC details", "NCC certificate"], (f) => ["certNo", "issuedBy", "file"].includes(f.name)),
    photos: {
      module: "documents", title: "Photo, signature & thumb impression", icon: "bi-person-bounding-box",
      desc: "Clear scans on a plain light background. JPG, 20-500 KB each.",
      fields: [
        { name: "photo", label: "Photo", type: "upload", kind: "image", orientation: "portrait", hint: "Passport size, taller than wide", icon: "bi-person-bounding-box" },
        { name: "signature", label: "Signature", type: "upload", kind: "image", orientation: "landscape", hint: "Black or blue ink, wider than tall", icon: "bi-pen" },
        { name: "thumb", label: "Left thumb impression", type: "upload", kind: "image", hint: "Left thumb, clear ridges", icon: "bi-fingerprint" },
        { name: "consent", label: "I confirm that the photo, signature and left thumb impression are my own, recent and clear. I understand that images that are not mine, or are unclear, can lead to my application being rejected.", type: "check", span: 4, box: true }
      ],
      check: (v) => (v.consent ? [] : [["consent", "Tick the box to confirm the images are yours."]])
    }
  };
  Object.entries(SECTIONS).forEach(([key, s]) => (s.key = key));

  // ---------- lists (rows that are added, saved and deleted one by one)
  const ONCE_ONLY = ["SSLC", "HSC", "Diploma"];
  const LISTS = {
    education: {
      key: "education", module: "education", title: "Educational qualifications", icon: "bi-mortarboard", rowIcon: "bi-mortarboard",
      desc: "Add each qualification separately. SSLC, HSC and Diploma can be added only once.",
      addLabel: "Add qualification", empty: "No qualifications yet.",
      gate: "qual", gateHint: "Choose the qualification first. SSLC, HSC and Diploma can be added only once.",
      unique: { field: "qual", values: ONCE_ONLY }, dropEmptyNew: true,
      fields: [
        { name: "qual", label: "Qualification", type: "select", options: ["SSLC", "HSC", "Diploma", "UG Degree", "PG Degree", "Doctorate"] },
        { name: "board", label: "Board / university", type: "text", max: 200, span: 2 },
        { name: "certNo", label: "Certificate number", type: "text", max: 30, rules: [R.certNo] },
        { name: "institution", label: "Institution name", type: "text", max: 200, span: 2 },
        { name: "instPlace", label: "Institution place", type: "text", max: 100, span: 2, placeholder: "Town, district" },
        { name: "course", label: "Course name", type: "text", max: 60, span: 2, placeholder: "e.g. B.Sc.", when: (v) => !["SSLC", "HSC"].includes(v.qual) },
        { name: "branch", label: "Branch / subject", type: "text", max: 100, span: 2, placeholder: "e.g. Physics", when: (v) => !["SSLC", "HSC"].includes(v.qual) },
        { name: "yearFrom", label: "Year joined", type: "digits", max: 4, rules: [R.year] },
        { name: "yearPassed", label: "Year passed", type: "digits", max: 4, rules: [R.year, (v, all) => (all.yearFrom && Number(v) < Number(all.yearFrom) ? "The year passed must be after the year joined." : null)] },
        { name: "medium", label: "Medium of study", type: "select", options: ["Tamil", "English", "Other"], span: 2 },
        { name: "resultType", label: "Result as", type: "seg", options: [{ value: "MARKS", label: "Marks" }, { value: "PERCENTAGE", label: "Percentage" }, { value: "CGPA", label: "CGPA" }], default: "MARKS", span: 2 },
        { name: "marksGot", label: "Marks obtained", type: "decimal", max: 6, when: (v) => v.resultType === "MARKS" },
        { name: "marksMax", label: "Maximum marks", type: "decimal", max: 6, when: (v) => v.resultType === "MARKS" },
        { name: "score", label: (v) => (v.resultType === "CGPA" ? "CGPA (out of 10)" : "Percentage"), type: "decimal", max: 5, when: (v) => v.resultType !== "MARKS",
          rules: [(v, all) => (all.resultType === "CGPA" ? (Number(v) <= 10 ? null : "CGPA cannot be more than 10.") : Number(v) <= 100 ? null : "Enter a percentage from 0 to 100.")] },
        { name: "file", label: "Certificate", type: "upload", kind: "pdf", span: 4 }
      ],
      check(v) {
        const list = [];
        if (v.resultType === "MARKS" && v.marksGot && v.marksMax && Number(v.marksGot) > Number(v.marksMax)) list.push(["marksGot", "Marks obtained cannot be more than the maximum."]);
        if (v.resultType === "MARKS" && Boolean(v.marksGot) !== Boolean(v.marksMax)) list.push([v.marksGot ? "marksMax" : "marksGot", "Enter both marks obtained and maximum marks."]);
        return list;
      },
      // accordion header: qualification; course | institution | year; result
      summary(v) {
        const result = v.resultType === "MARKS" && v.marksGot && v.marksMax ? `${((v.marksGot / v.marksMax) * 100).toFixed(1)}%` : v.resultType === "CGPA" && v.score ? `CGPA ${v.score}` : v.score ? `${v.score}%` : "";
        return { title: v.qual || "Qualification", sub: [[v.course, v.branch].filter(Boolean).join(" "), v.institution || v.board, v.yearPassed].filter(Boolean).join(" | "), extra: result };
      }
    },
    experience: {
      key: "experience", module: "employment", title: "Work experience", icon: "bi-briefcase", rowIcon: "bi-briefcase", optional: true,
      columns: ["Employment information", "Employment duration"],
      desc: "Each job with its dates and experience certificate or NOC.", addLabel: "Add employment", empty: "No work experience added.",
      fields: [
        { name: "type", label: "Employer type", type: "select", options: ["State Government", "Central Government", "State PSU", "Central PSU", "Local body", "Government aided", "Private", "On contract", "Outsourced", "Other"], col: 1, span: 2 },
        { name: "org", label: "Department / organisation", type: "text", max: 150, col: 1, span: 2 },
        { name: "post", label: "Designation", type: "text", max: 100, col: 1 },
        { name: "empId", label: "Employee ID", type: "text", max: 30, col: 1 },
        { name: "from", label: "From date", type: "date", rules: [R.past], col: 2 },
        { name: "to", label: "To date", type: "date", rules: [R.past, R.after("from", "This date must be after the from date.")], when: (v) => !v.current, col: 2 },
        { name: "current", label: "I currently work here", type: "check", span: 2, col: 2 },
        { name: "period", label: "Period", type: "period", from: "from", to: "to", current: "current", col: 2 },
        { name: "years", label: "Years of experience", type: "years", from: "from", to: "to", current: "current", col: 2 },
        { name: "file", label: "Experience certificate / NOC", type: "upload", kind: "pdf", span: 2, col: 2 }
      ],
      summary: (v) => ({ title: [v.post, v.org].filter(Boolean).join(", ") || "Work experience", sub: [v.type, Schema.period(v.from, v.current ? todayIso() : v.to)].filter(Boolean).join(" | ") }),
      /** Total experience; overlapping periods are counted once. */
      total(rows) {
        if (!rows.length) return "";
        const spans = rows.map((r) => [r.values.from, r.values.current ? todayIso() : r.values.to]).filter(([f, t]) => f && t && t >= f).sort((a, b) => a[0].localeCompare(b[0]));
        const merged = [];
        spans.forEach(([f, t]) => {
          const last = merged[merged.length - 1];
          if (last && f <= last[1]) { if (t > last[1]) last[1] = t; } else merged.push([f, t]);
        });
        const m = merged.reduce((sum, [f, t]) => sum + Schema.months(f, t), 0);
        return `Total experience: ${Schema.describeMonths(m)}${merged.length < spans.length ? " (overlapping periods counted once)" : ""}`;
      }
    },
    sports: {
      key: "sports", module: "employment", title: "Sports", icon: "bi-trophy", rowIcon: "bi-trophy", optional: true,
      desc: "Add each sports achievement you want to claim, with its certificate.", addLabel: "Add achievement", empty: "No sports achievements added.",
      fields: [
        { name: "sport", label: "Sport / game", type: "text", max: 60 },
        { name: "discipline", label: "Event / discipline", type: "text", max: 80 },
        { name: "level", label: "Level of participation", type: "select", options: ["District", "State", "National", "International"] },
        { name: "result", label: "Achievement", type: "select", options: ["Participated", "First place", "Second place", "Third place"] },
        { name: "year", label: "Year", type: "digits", max: 4, rules: [R.year] },
        { name: "certNo", label: "Certificate number", type: "text", max: 30, rules: [R.certNo] },
        { name: "issuedBy", label: "Issued by", type: "text", max: 150, span: 2, placeholder: "e.g. Sports Development Authority of Tamil Nadu" },
        { name: "file", label: "Sports certificate", type: "upload", kind: "pdf", span: 4 }
      ],
      summary: (v) => ({ title: [v.sport, v.discipline].filter(Boolean).join(" · ") || "Sports achievement", sub: [v.level, v.result, v.year].filter(Boolean).join(" | ") })
    },
    otherDocs: {
      key: "otherDocs", module: "employment", title: "Other documents", icon: "bi-files", rowIcon: "bi-file-earmark-text", optional: true, max: 3,
      desc: "Up to 3 more PDF documents that support your application.", addLabel: "Add document", empty: "No other documents.",
      fields: [
        { name: "title", label: "Document name", type: "text", max: 100, span: 2, placeholder: "e.g. Conduct certificate" },
        { name: "file", label: "Document", type: "upload", kind: "pdf", span: 4 }
      ],
      summary: (v) => ({ title: v.title || "Document", sub: v.file || "No file yet" })
    }
  };

  // two columns in the rows of these lists
  Object.assign(LISTS.education, twoCols(LISTS.education, ["Qualification & institution", "Study period & result"],
    (f) => ["yearFrom", "yearPassed", "medium", "resultType", "marksGot", "marksMax", "score", "file"].includes(f.name)));
  Object.assign(LISTS.sports, twoCols(LISTS.sports, ["Achievement", "Sports certificate"], (f) => ["certNo", "issuedBy", "file"].includes(f.name)));

  /**
   * Values of a section with its "same as" box ticked or not (the copied fields when ticked).
   * Used when the applicant ticks the box on the card, without opening the form.
   */
  function sameAsValues(s, key, on) {
    const def = SECTIONS[key];
    return { ...valuesOf(s, key), [def.sameAs.field]: on, ...(on ? def.sameAs.copy(s) : {}) };
  }
  /** Keeps data that depends on another section in step after a save (communication = permanent address). */
  function afterSave(st, key) {
    if (key === "address" && st.sections.commAddress && st.sections.commAddress.commSamePerm) st.sections.commAddress = sameAsValues(st, "commAddress", true);
  }

  // ---------- left menu
  const MODULES = [
    { key: "dashboard", title: "Dashboard", page: "dashboard.html", icon: "bi-grid-1x2" },
    { key: "profile", title: "Profile", page: "profile.html", icon: "bi-person-vcard" },
    { key: "history", title: "History", page: "history.html", icon: "bi-clock-history" },
    { key: "settings", title: "Settings", page: "settings.html", icon: "bi-gear" }
  ];
  // ---------- profile tabs: [kind, key, options] cards; kinds: s = section, l = list, c = custom card, h = group heading;
  //            options.half: two half cards next to each other share a row
  const TABS = [
    { key: "personal", title: "Personal Details", icon: "bi-person", cards: [["c", "contact"], ["c", "aadhaar", { half: true }], ["s", "personal", { half: true }]], verified: 3 },
    { key: "address", title: "Address", icon: "bi-geo-alt", cards: [["s", "address", { half: true }], ["s", "commAddress", { half: true }]] },
    { key: "education", title: "Education Details", icon: "bi-mortarboard", cards: [["l", "education"]] },
    { key: "social", title: "Social Details", icon: "bi-people", cards: [["s", "caste", { half: true }], ["s", "nativity", { half: true }]] },
    { key: "employment", title: "Employment", icon: "bi-briefcase", cards: [["h", "Work experience"], ["l", "experience"], ["h", "Identification & income"], ["s", "identity"],
      ["h", "Additional employment and eligibility information"], ["s", "pstm"], ["s", "exsm"], ["s", "widow"], ["s", "pwbd"], ["l", "sports"], ["s", "ncc"],
      ["h", "Other supporting documents"], ["l", "otherDocs"]] },
    { key: "specialcategory", title: "Special Category", icon: "bi-shield-check", cards: [["c", "special"]] },
    { key: "documents", title: "Specimens", icon: "bi-person-bounding-box", cards: [["s", "photos"]] },
    { key: "preview", title: "Preview Details", icon: "bi-eye", cards: [["c", "preview"]], summary: true },
    { key: "payment", title: "Pay & Complete", icon: "bi-credit-card", cards: [["c", "payment"]], summary: true }
  ];
  const DATA_TABS = TABS.filter((t) => !t.summary).map((t) => t.key);
  const tabOf = (kind, key) => TABS.find((t) => t.cards.some(([k, x]) => k === kind && x === key));
  const PROFILE_MODULES = DATA_TABS; // kept for older callers

  // ---------- helpers used by pages and the form engine
  const optionList = (opts, v) => (typeof opts === "function" ? opts(v) : opts || []).map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const visible = (f, v, s) => !f.when || f.when(v, s);
  const COUNTED = ["text", "upper", "digits", "decimal", "date", "select", "pills", "upload", "esevai"];
  /** Values of a section as saved (defaults applied). */
  function valuesOf(s, key) {
    const def = SECTIONS[key];
    const saved = (s.sections && s.sections[key]) || {};
    const v = {};
    def.fields.forEach((f) => {
      if (!f.name) return;
      const d = typeof f.default === "function" ? f.default(s) : f.default;
      v[f.name] = saved[f.name] !== undefined ? saved[f.name] : d !== undefined ? d : f.type === "check" ? false : "";
    });
    return v;
  }
  function count(fields, v, s) {
    let filled = 0, total = 0;
    fields.forEach((f) => {
      if (!COUNTED.includes(f.type) || !visible(f, v, s)) return;
      total++;
      if (v[f.name]) filled++;
    });
    return { filled, total };
  }
  /** Completion of one section: { filled, total, saved }. */
  function sectionProgress(s, key) {
    const def = SECTIONS[key];
    const v = valuesOf(s, key);
    const c = count(def.fields, v, s);
    return { ...c, saved: Boolean(s.sections && s.sections[key]) };
  }
  function listProgress(s, key) {
    const rows = (s.rows && s.rows[key]) || [];
    let filled = 0, total = 0;
    rows.forEach((r) => { const c = count(LISTS[key].fields, r.values, s); filled += c.filled; total += c.total; });
    return { filled, total, rows: rows.length };
  }
  /** Completion of one saved list row (for its Completed / Incomplete tag). */
  const listRowProgress = (key, values, s) => count(LISTS[key].fields, values || {}, s);
  /** Completion per profile tab ({ filled, total, pct, status: complete | incomplete | pending }) and overall. */
  function completion(s) {
    const out = {};
    let done = 0;
    TABS.filter((t) => !t.summary).forEach((t) => {
      let filled = t.verified || 0, total = t.verified || 0;
      t.cards.forEach(([kind, k]) => {
        if (kind === "s" && !SECTIONS[k].optional) { const p = sectionProgress(s, k); filled += p.filled; total += p.total; }
        if (kind === "l" && !LISTS[k].optional) {
          const p = listProgress(s, k);
          if (!p.rows) { total += 1; return; } // a required list with no rows counts as one empty item
          filled += p.filled; total += p.total;
        }
      });
      const pct = total ? Math.round((filled / total) * 100) : 0;
      const status = total && filled >= total ? "complete" : filled > (t.verified || 0) ? "incomplete" : "pending";
      if (status === "complete") done++;
      out[t.key] = { filled, total, pct, status };
    });
    const all = DATA_TABS.reduce((a, k) => ({ filled: a.filled + out[k].filled, total: a.total + out[k].total }), { filled: 0, total: 0 });
    out.overall = { ...all, pct: all.total ? Math.round((all.filled / all.total) * 100) : 0, completed: done, pending: DATA_TABS.length - done, tabs: DATA_TABS.length };
    out.profile = out.overall;
    return out;
  }
  /** Sections and lists not yet complete, in tab order (for "pending actions"). */
  function nextSteps(s) {
    const steps = [];
    TABS.filter((t) => !t.summary).forEach((t) => t.cards.forEach(([kind, k]) => {
      if (kind === "s" && !SECTIONS[k].optional) {
        const p = sectionProgress(s, k);
        if (p.filled < p.total) steps.push({ tab: t.key, tabTitle: t.title, page: `profile.html#sec-${k}`, title: SECTIONS[k].title, icon: SECTIONS[k].icon, left: p.total - p.filled });
      }
      if (kind === "l" && !LISTS[k].optional) {
        const p = listProgress(s, k);
        if (!p.rows || p.filled < p.total) steps.push({ tab: t.key, tabTitle: t.title, page: `profile.html#list-${k}`, title: LISTS[k].title, icon: LISTS[k].icon, left: p.rows ? p.total - p.filled : null });
      }
    }));
    return steps;
  }

  /** Activation fee (same rules as the server). */
  function fee(s) {
    const c = valuesOf(s, "caste");
    const gender = s.ekyc.gender;
    const marital = valuesOf(s, "personal").maritalStatus;
    const label = (COMMUNITIES.find((x) => x.value === c.community) || {}).label || "Not selected";
    const has = (k) => Boolean(valuesOf(s, k).on);
    if (["SC", "SCA", "ST"].includes(c.community)) return { rule: "Exempt: SC / SCA / ST", amount: 0, label };
    if (has("pwbd")) return { rule: "Exempt: PwBD", amount: 0, label };
    if (has("widow") && gender === "F" && marital === "WID") return { rule: "Exempt: destitute widow", amount: 0, label };
    if (has("exsm")) return { rule: "Exempt: ex-serviceman", amount: 0, label };
    if (gender === "F" || gender === "T") return { rule: "Concession: women / transgender", amount: 100, label };
    if (["BC", "BCM", "MBC_DNC"].includes(c.community)) return { rule: "Concession: BC / BCM / MBC-DNC", amount: 125, label };
    return { rule: "Standard fee", amount: 150, label };
  }

  /**
   * Certificates that can be verified with e-Sevai from the details entered, or uploaded manually.
   * status: VERIFIED (e-Sevai), UPLOADED (manual copy) or MISSING (neither yet). No officer review.
   */
  const CERT_SLOTS = [
    { section: "caste", p: "comm", label: "Community certificate", page: "profile.html#sec-caste", applies: (s) => Boolean(communityOf(s)) },
    { section: "nativity", p: "nat", label: "Nativity certificate", page: "profile.html#sec-nativity", applies: () => true },
    { section: "identity", p: "income", label: "Income certificate", page: "profile.html#sec-identity", applies: () => true },
    { section: "widow", p: "widow", label: "Destitute widow certificate", page: "profile.html#sec-widow", applies: (s) => s.ekyc.gender === "F" && valuesOf(s, "widow").on === true }
  ];
  function certStatus(s, slot) {
    const v = valuesOf(s, slot.section);
    const doc = s.docs[`${slot.section}.${slot.p}File`];
    if (v[`${slot.p}Verify`] === "esevai" && v[`${slot.p}Esevai`] === "VERIFIED") return { status: "VERIFIED", detail: v[`${slot.p}CertNo`], how: "Verified with e-Sevai" };
    if (v[`${slot.p}Verify`] === "upload" && doc) return { status: "UPLOADED", detail: doc.name, how: "Uploaded by you" };
    return { status: "MISSING", detail: v[`${slot.p}CertNo`] ? `Certificate no. ${v[`${slot.p}CertNo`]}` : "", how: "Not verified or uploaded yet" };
  }
  /**
   * Status of the certificate in a section, or null when the section has none: e-Sevai slots, or the upload of a
   * special category that the applicant said applies (a declaration with a certificate, not a verified claim).
   */
  const sectionCert = (s, key) => {
    const slot = CERT_SLOTS.find((x) => x.section === key);
    if (slot) return slot.applies(s) ? certStatus(s, slot) : null;
    const def = SECTIONS[key];
    if (!def || !def.toggle || valuesOf(s, key).on !== true) return null;
    const up = def.fields.find((f) => f.type === "upload");
    const doc = up && s.docs[`${key}.${up.name}`];
    return doc ? { status: "UPLOADED", detail: doc.name, how: "Uploaded by you" } : { status: "MISSING", detail: "", how: "Certificate not uploaded yet" };
  };
  function verificationItems(s) {
    const items = [
      { key: "mobile", group: "Identity", label: "Mobile number", detail: Store.mask(s.account.mobile), status: "VERIFIED", tag: "Verified (OTP)", how: "OTP at registration" },
      { key: "email", group: "Identity", label: "Email", detail: s.account.email, status: "VERIFIED", tag: "Verified (OTP)", how: "OTP at registration" },
      { key: "aadhaar", group: "Identity", label: "Aadhaar e-KYC", detail: `XXXX XXXX ${s.account.aadhaarLast4}`, status: "VERIFIED", tag: "Verified (UIDAI)", how: "UIDAI OTP" }
    ];
    const slotDocs = new Set();
    CERT_SLOTS.forEach((slot) => {
      if (!slot.applies(s)) return;
      slotDocs.add(`${slot.section}.${slot.p}File`);
      items.push({ key: slot.section, group: "Certificates", label: slot.label, page: slot.page, esevai: true, ...certStatus(s, slot) });
    });
    Object.entries(s.docs || {}).forEach(([key, d]) => {
      if (slotDocs.has(key)) return;
      const photo = ["photos.photo", "photos.signature", "photos.thumb"].includes(key);
      items.push({ key, group: photo ? "Specimens" : "Other documents", label: d.label, detail: d.name, status: "UPLOADED", how: "Uploaded by you", page: d.page });
    });
    return items;
  }

  const period = (from, to) => {
    if (!from || !to || to < from) return "";
    const f = new Date(from), t = new Date(to);
    let m = (t.getFullYear() - f.getFullYear()) * 12 + (t.getMonth() - f.getMonth());
    if (t.getDate() < f.getDate()) m--;
    if (m < 1) return "Less than a month";
    const y = Math.floor(m / 12), mo = m % 12;
    return [y && `${y} year${y === 1 ? "" : "s"}`, mo && `${mo} month${mo === 1 ? "" : "s"}`].filter(Boolean).join(" ");
  };
  const describeMonths = (m) => {
    if (m < 1) return "less than a month";
    const y = Math.floor(m / 12), mo = m % 12;
    return [y && `${y} year${y === 1 ? "" : "s"}`, mo && `${mo} month${mo === 1 ? "" : "s"}`].filter(Boolean).join(" ");
  };
  const months = (from, to) => {
    if (!from || !to || to < from) return 0;
    const f = new Date(from), t = new Date(to);
    let m = (t.getFullYear() - f.getFullYear()) * 12 + (t.getMonth() - f.getMonth());
    if (t.getDate() < f.getDate()) m--;
    return Math.max(0, m);
  };

  return { SECTIONS, LISTS, MODULES, TABS, DATA_TABS, tabOf, PROFILE_MODULES, COMMUNITIES, R, optionList, visible, valuesOf, sectionProgress, listProgress, listRowProgress, sameAsValues, afterSave, completion, nextSteps, fee, verificationItems, sectionCert, CERT_SLOTS, period, months, describeMonths, dmy, todayIso };
})();