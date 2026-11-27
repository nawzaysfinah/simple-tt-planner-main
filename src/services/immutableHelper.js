import { DAYS, SLOTS_PER_DAY, IMMUTABLE_SLOT_ID } from '../constants';

/**
 * The class code is the first line of a class name. The planning workbook may put
 * the mentor on a second line ("QI2701A\nMark"), while the Immutables sheet only
 * has the code ("QI2701A").
 * @param {string} name - Class name
 * @returns {string} Class code
 */
export const getClassCode = (name) => String(name ?? '').split(/\r?\n/)[0].trim();

/**
 * Find the class an immutable slot belongs to: exact name first, then class code.
 * @param {Array<string>} classNames - Class names as used by the timetables
 * @param {string} immutableClass - Class as written on the immutable slot
 * @returns {string|undefined} Matching class name
 */
export const findClassName = (classNames, immutableClass) =>
    classNames.find(name => name === immutableClass) ||
    classNames.find(name => getClassCode(name) === getClassCode(immutableClass));

/**
 * Work out which timetable cells an immutable slot occupies.
 * @param {Object} immutable - Immutable slot definition
 * @param {Array<string>} classNames - Class names as used by the timetables
 * @returns {Object} { id, className, dayIndex, dayName, slots, slotNum, duration } or { error }
 */
export const resolveImmutableSlot = (immutable, classNames) => {
    const id = immutable.id || immutable.ID || IMMUTABLE_SLOT_ID;
    const immutableClass = immutable.class || immutable.Class;
    const dayName = immutable.day || immutable.Day;
    const slotNum = immutable.slot ?? immutable.Slot;
    const duration = immutable.duration || immutable.Duration || 1;

    if (!immutableClass || !dayName || slotNum === undefined || slotNum === null) {
        return { error: `Invalid immutable slot entry: ${JSON.stringify(immutable)}` };
    }

    const dayIndex = DAYS.findIndex(d => d.toLowerCase() === String(dayName).toLowerCase());
    if (dayIndex === -1) {
        return { error: `Invalid day in immutable slots: ${dayName}` };
    }

    if (slotNum < 0 || slotNum >= SLOTS_PER_DAY) {
        return { error: `Invalid slot number in immutable slots: ${slotNum}` };
    }

    const className = findClassName(classNames, immutableClass);
    if (!className) {
        return { error: `Class not found for immutable slot: ${immutableClass}` };
    }

    const slots = [];
    for (let slot = slotNum; slot < Math.min(slotNum + duration, SLOTS_PER_DAY); slot++) {
        slots.push(slot);
    }

    return { id, className, dayIndex, dayName, slots, slotNum, duration };
};

/**
 * Put immutable slots onto already-generated timetables (e.g. from a saved state
 * file). Any session clashing with an immutable slot is removed in full from the
 * class and lecturer timetables, so it can be re-planned around the immutable.
 * Does not modify the input.
 * @param {Object} timetables - Class and "person-" timetables
 * @param {Array} immutableSlots - List of immutable slot definitions
 * @returns {Object} { timetables, displacedIds, errors }
 */
export const overlayImmutableSlots = (timetables, immutableSlots) => {
    const classNames = Object.keys(timetables).filter(key => !key.startsWith('person-'));
    const resolved = immutableSlots.map(immutable => resolveImmutableSlot(immutable, classNames));
    const errors = resolved.filter(r => r.error).map(r => r.error);
    const placeable = resolved.filter(r => !r.error);

    const displaced = new Set();
    placeable.forEach(({ className, dayIndex, slots }) => {
        slots.forEach(slot => {
            const current = timetables[className][dayIndex][slot];
            if (current > 0 && current < IMMUTABLE_SLOT_ID) displaced.add(current);
        });
    });

    const updated = {};
    Object.entries(timetables).forEach(([key, week]) => {
        updated[key] = week.map(day => day.map(id => (displaced.has(id) ? 0 : id)));
    });

    placeable.forEach(({ id, className, dayIndex, slots }) => {
        slots.forEach(slot => {
            updated[className][dayIndex][slot] = id;
        });
    });

    return { timetables: updated, displacedIds: [...displaced], errors };
};
