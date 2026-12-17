import './style.css';
import { supabase } from './supabaseClient.js';

const $ = (id) => document.getElementById(id);

// DATABASE DATA
let rows = [];
let courses = [];
let departments = [];

// AUTHENTICATION STATE
let sessionVersion = 0;
let accessReady = false;
let isAdmin = false;

// ADMIN USER IDS
const ADMIN_IDS = [
  '31f4aa6a-9eb8-4383-ac48-caff197a487a',
  '68594919-543e-4fa3-a8e3-c17d51595ba3',
  'eb9ca443-effb-4923-bf67-61e7f3fc7cd5'
];

// MESSAGE
const say = (message) => {
  $('message').textContent = message;
};

// CLEAR FORM
function clearForm() {
  $('student-form').reset();
  $('student-id').value = '';
}

// GET COURSE
function getCourse(courseId) {
  return courses.find(
    (c) => String(c.course_id) === String(courseId)
  );
}

// GET DEPARTMENT
function getDepartment(departmentId) {
  return departments.find(
    (d) => String(d.department_id) === String(departmentId)
  );
}

// RENDER STUDENT RECORDS
function render() {
  const term = $('search').value.trim().toLowerCase();

  $('list').replaceChildren();

  const visible = rows.filter((s) =>
    `${s.student_no} ${s.first_name} ${s.last_name} ${s.email}`
      .toLowerCase()
      .includes(term)
  );

  $('record-count').textContent =
    `Showing ${visible.length} of ${rows.length} student records.`;

  if (!visible.length) {
    const li = document.createElement('li');
    li.textContent = 'No matching records found.';
    $('list').append(li);
    return;
  }

  for (const s of visible) {
    const course = getCourse(s.course_id);

    const department = course
      ? getDepartment(course.department_id)
      : null;

    const li = document.createElement('li');

    const text = document.createElement('p');

    text.textContent =
      `Student No: ${s.student_no} | ` +
      `Name: ${s.first_name} ${s.last_name} | ` +
      `Year: ${s.year_level} | ` +
      `Email: ${s.email} | ` +
      `Course: ${course?.course_code ?? 'No course'} | ` +
      `Course Name: ${course?.course_name ?? 'No course'} | ` +
      `Department: ${department?.department ?? 'No department'} | ` +
      `Updated: ${s.updated_at}`;

    // EDIT BUTTON
    const edit = document.createElement('button');

    edit.type = 'button';
    edit.textContent = 'Edit';

    edit.onclick = () => {
      $('student-id').value = s.id;
      $('student-no').value = s.student_no;
      $('first-name').value = s.first_name;
      $('last-name').value = s.last_name;
      $('year').value = String(s.year_level);
      $('student-email').value = s.email;
      $('course').value = s.course_id ?? '';

      say(`Editing student ${s.student_no}.`);

      $('student-no').focus();
    };

    // DELETE BUTTON
    const remove = document.createElement('button');

    remove.type = 'button';
    remove.textContent = 'Delete';

    remove.onclick = async () => {
      if (!accessReady || !isAdmin) {
        return say('Administrator access required.');
      }

      if (!confirm(`Delete student ${s.student_no}?`)) {
        return;
      }

      const { data, error } = await supabase
        .from('students')
        .delete()
        .eq('id', s.id)
        .select('id');

      if (error) {
        return say('Delete failed: ' + error.message);
      }

      if (!data?.length) {
        return say(
          'No record deleted. Check administrator permissions and RLS policies.'
        );
      }

      await load();

      say('Student deleted successfully.');
    };

    li.append(text, edit, remove);

    $('list').append(li);
  }
}

// LOAD DATABASE RECORDS
async function load(version = sessionVersion) {
  if (!accessReady || !isAdmin) {
    return;
  }

  say('Loading database records...');

  const [studentResult, courseResult, departmentResult] =
    await Promise.all([
      supabase
        .from('students')
        .select('*')
        .order('last_name'),

      supabase
        .from('course')
        .select('*')
        .order('course_code'),

      supabase
        .from('department')
        .select('*')
        .order('department')
    ]);

  if (version !== sessionVersion) return;

  const error = [
    studentResult.error,
    courseResult.error,
    departmentResult.error
  ].find(Boolean);

  if (error) {
    say('Database error: ' + error.message);
    return;
  }

  rows = studentResult.data ?? [];
  courses = courseResult.data ?? [];
  departments = departmentResult.data ?? [];

  // UPDATE COURSE DROPDOWN
  const selected = $('course').value;

  $('course').replaceChildren(
    new Option('Choose a course', '')
  );

  for (const c of courses) {
    $('course').add(
      new Option(
        `${c.course_code} - ${c.course_name}`,
        c.course_id
      )
    );
  }

  $('course').value = selected;

  render();

  say(
    `Successfully loaded ${rows.length} students, ` +
    `${courses.length} courses, and ` +
    `${departments.length} departments.`
  );
}

// CHECK ADMIN ACCESS
async function checkAdmin(userId) {
  // First verify against the approved administrator IDs.
  if (!ADMIN_IDS.includes(userId)) {
    return false;
  }

  // Then verify that the administrator is registered
  // in the Supabase admin_users table.
  const { data, error } = await supabase
    .from('admin_users')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('Admin verification error:', error);
    throw error;
  }

  return !!data;
}

// SYNCHRONIZE AUTHENTICATION
async function syncSession() {
  const version = ++sessionVersion;

  const { data, error } = await supabase.auth.getSession();

  if (version !== sessionVersion) return;

  accessReady = !!data.session && !error;
  isAdmin = false;

  rows = [];
  courses = [];
  departments = [];

  $('list').replaceChildren();

  $('course').replaceChildren(
    new Option('Choose a course', '')
  );

  $('record-count').textContent = '';
  $('report').textContent = '';

  clearForm();

  if (!accessReady) {
    $('app').hidden = true;
    $('login').hidden = false;

    $('auth-message').textContent =
      error?.message ?? 'Sign in to continue.';

    return;
  }

  const user = data.session.user;

  $('logged-user').textContent =
    `Signed in as: ${user.email}`;

  try {
    isAdmin = await checkAdmin(user.id);
  } catch (e) {
    if (version !== sessionVersion) return;

    accessReady = false;

    await supabase.auth.signOut();

    $('app').hidden = true;
    $('login').hidden = false;

    $('auth-message').textContent =
      'Unable to verify administrator access: ' + e.message;

    return;
  }

  if (version !== sessionVersion) return;

  if (!isAdmin) {
    $('app').hidden = true;
    $('login').hidden = false;

    $('auth-message').textContent =
      'Your account is registered but does not have administrator access.';

    return;
  }

  $('app').hidden = false;
  $('login').hidden = true;

  $('auth-message').textContent = '';

  await load(version);
}

// LOGIN
$('login').onsubmit = async (event) => {
  event.preventDefault();

  $('auth-message').textContent = 'Signing in...';

  const { error } = await supabase.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('password').value
  });

  if (error) {
    $('auth-message').textContent = error.message;
    return;
  }

  $('password').value = '';

  await syncSession();
};

// REGISTER
$('register').onclick = async () => {
  if (!$('login').reportValidity()) {
    return;
  }

  const password = $('password').value;

  if (password.length < 8) {
    $('auth-message').textContent =
      'Password must contain at least 8 characters.';
    return;
  }

  $('auth-message').textContent = 'Creating account...';

  const { data, error } = await supabase.auth.signUp({
    email: $('email').value.trim(),
    password,
    options: {
      emailRedirectTo: window.location.origin
    }
  });

  if (error) {
    $('auth-message').textContent = error.message;
    return;
  }

  $('password').value = '';

  $('auth-message').textContent = data.session
    ? 'Account created. Administrator approval is required for access.'
    : 'Registration successful. Check your email to confirm your account. Administrator approval is required for CRUD access.';
};

// LOGOUT
$('logout').onclick = async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    $('auth-message').textContent = error.message;
    return;
  }

  await syncSession();
};

// ADD OR UPDATE STUDENT
$('student-form').onsubmit = async (event) => {
  event.preventDefault();

  if (!accessReady || !isAdmin) {
    return say('Administrator access required.');
  }

  const courseValue = $('course').value;

  const record = {
    student_no: $('student-no').value.trim(),
    first_name: $('first-name').value.trim(),
    last_name: $('last-name').value.trim(),
    year_level: Number($('year').value),
    email: $('student-email').value.trim(),
    course_id: courseValue ? Number(courseValue) : null
  };

  // VALIDATION
  if (
    !record.student_no ||
    !record.first_name ||
    !record.last_name ||
    !record.email ||
    !Number.isInteger(record.year_level) ||
    record.year_level < 1 ||
    record.year_level > 4
  ) {
    return say('Please complete all required fields correctly.');
  }

  const id = $('student-id').value;

  say('Saving student...');

  const query = id
    ? supabase
        .from('students')
        .update(record)
        .eq('id', id)
    : supabase
        .from('students')
        .insert(record);

  const { data, error } = await query.select('id');

  if (error) {
    return say('Save failed: ' + error.message);
  }

  if (!data?.length) {
    return say(
      'No changes saved. Check administrator permissions and RLS policies.'
    );
  }

  clearForm();

  await load();

  say(
    id
      ? 'Student updated successfully.'
      : 'Student added successfully.'
  );
};

// CLEAR FORM
$('clear').onclick = () => {
  clearForm();
  say('Form cleared.');
};

// REFRESH
$('refresh').onclick = () => {
  load();
};

// SEARCH
$('search').oninput = render;

// COUNT STUDENTS BY COURSE
$('count').onclick = async () => {
  if (!accessReady || !isAdmin) {
    return say('Administrator access required.');
  }

  const courseId = $('course').value;

  if (!courseId) {
    $('report').textContent =
      'Please select a course first.';
    return;
  }

  $('report').textContent = 'Generating report...';

  const { data, error } = await supabase.rpc(
    'count_students_by_course',
    {
      p_course_id: Number(courseId)
    }
  );

  $('report').textContent = error
    ? 'Report error: ' + error.message
    : `Total students in selected course: ${data}`;
};

// AUTH STATE LISTENER
supabase.auth.onAuthStateChange(() => {
  setTimeout(() => {
    syncSession().catch((e) => {
      console.error('Session error:', e);
      say(e.message);
    });
  }, 0);
});

// INITIAL SESSION CHECK
syncSession().catch((e) => {
  console.error('Initial session error:', e);
  $('auth-message').textContent = e.message;
});