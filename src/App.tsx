import {
  useEffect,
  useMemo,
  useState,
} from "react";
import OnboardingFlow, {
  type AppUser,
  type CircleGroup,
  type Gender,
  type GroupRole,
  loadStoredGroups,
  loadStoredUser,
  saveStoredGroups,
  saveStoredUser,
  setStoredLoginState,
} from "./OnboardingFlow";
import ScheduleForm, {
  type NewScheduleData,
} from "./ScheduleForm";
import { supabase } from "./lib/supabase";
import "./App.css";

type MenuName =
  | "予定"
  | "カレンダー"
  | "メンバー"
  | "マイページ";

type ScheduleFilter =
  | "すべて"
  | "出席予定"
  | "未回答";

type AttendanceStatus =
  | "出席"
  | "欠席"
  | "未定"
  | "未回答";

type Schedule = {
  id: number;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
  responseStart: string;
  responseDeadline: string;
};

type ScheduleDatabaseRow = {
  id: number | string;
  title: string;
  event_date: string;
  start_time: string;
  end_time: string;
  location: string;
  description: string | null;
  response_start: string;
  response_deadline: string;
};

type MemberRole = "admin" | "member";

type Member = {
  id: number;
  name: string;
  gender: Gender;
  birthday: string;
  university: string;
  facultyDepartment: string;
  grade: string;
  introduction: string;
  role: MemberRole;
};

type AdminMemberProfile = {
  name: string;
  gender: Gender;
  birthday: string;
  university: string;
  department: string;
  grade: string;
  generation: number | string | null;
  address: string | null;
  introduction: string | null;
  avatar_url: string | null;
};

type AdminMemberDatabaseRow = {
  user_id: string;
  role: MemberRole;
  profiles:
    | AdminMemberProfile
    | AdminMemberProfile[]
    | null;
};

type AdminMember = {
  userId: string;
  name: string;
  gender: Gender;
  birthday: string;
  university: string;
  facultyDepartment: string;
  grade: string;
  generation: string;
  address: string;
  introduction: string;
  avatarUrl: string;
  role: MemberRole;
};

type AttendanceAnswerStatus = Exclude<
  AttendanceStatus,
  "未回答"
>;

type AttendanceDatabaseRow = {
  schedule_id: number | string;
  user_id: string;
  status: AttendanceAnswerStatus;
  comment: string | null;
};

type AttendanceRecord = {
  memberId: string;
  name: string;
  gender: Gender;
  status: AttendanceStatus;
  comment: string;
};

const initialSchedules: Schedule[] = [];

function createDefaultAttendanceRecords(
  memberList: AdminMember[],
): AttendanceRecord[] {
  return memberList.map((member) => ({
    memberId: member.userId,
    name: member.name,
    gender: member.gender,
    status: "未回答",
    comment: "",
  }));
}

const initialAttendanceRecords: Record<
  number,
  AttendanceRecord[]
> = {};

function createDateString(
  year: number,
  month: number,
  day: number,
) {
  const formattedMonth = String(month + 1).padStart(2, "0");
  const formattedDay = String(day).padStart(2, "0");

  return `${year}-${formattedMonth}-${formattedDay}`;
}

function toLocalDateTimeInputValue(
  dateTimeString: string,
) {
  const date = new Date(dateTimeString);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const localDate = new Date(
    date.getTime() -
      date.getTimezoneOffset() * 60 * 1000,
  );

  return localDate
    .toISOString()
    .slice(0, 16);
}

function mapScheduleRow(
  row: ScheduleDatabaseRow,
): Schedule {
  return {
    id: Number(row.id),
    title: row.title,
    date: row.event_date,
    startTime: row.start_time.slice(0, 5),
    endTime: row.end_time.slice(0, 5),
    location: row.location,
    description: row.description ?? "",
    responseStart:
      toLocalDateTimeInputValue(
        row.response_start,
      ),
    responseDeadline:
      toLocalDateTimeInputValue(
        row.response_deadline,
      ),
  };
}

function createScheduleDatabaseValues(
  data: NewScheduleData,
) {
  return {
    title: data.title,
    event_date: data.date,
    start_time: data.startTime,
    end_time: data.endTime,
    location: data.location,
    description: data.description,
    response_start: new Date(
      data.responseStart,
    ).toISOString(),
    response_deadline: new Date(
      data.responseDeadline,
    ).toISOString(),
  };
}

function formatScheduleDate(dateString: string) {
  const date = new Date(`${dateString}T00:00:00`);

  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
}

function formatDateTime(dateTimeString: string) {
  const date = new Date(dateTimeString);

  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function getScheduleEndTime(
  schedule: Schedule,
) {
  return new Date(
    `${schedule.date}T${schedule.endTime}`,
  ).getTime();
}

function isAttendancePeriodOpen(
  schedule: Schedule,
  currentTime: number,
) {
  const responseStartTime = new Date(
    schedule.responseStart,
  ).getTime();

  const responseDeadlineTime = new Date(
    schedule.responseDeadline,
  ).getTime();

  return (
    currentTime >= responseStartTime &&
    currentTime < responseDeadlineTime
  );
}

function calculateAge(birthday: string) {
  if (!birthday) {
    return null;
  }

  const birthDate = new Date(
    `${birthday}T00:00:00`,
  );
  const today = new Date();

  let age =
    today.getFullYear() -
    birthDate.getFullYear();

  const birthdayHasNotPassed =
    today.getMonth() <
    birthDate.getMonth() ||
    (today.getMonth() ===
      birthDate.getMonth() &&
      today.getDate() <
      birthDate.getDate());

  if (birthdayHasNotPassed) {
    age -= 1;
  }

  return age;
}

function App() {
  const [loggedInUser, setLoggedInUser] =
    useState<AppUser | null>(() =>
      loadStoredUser(),
    );

    const [isAuthenticated, setIsAuthenticated] =
    useState(false);

  const [isOnboardingOpen, setIsOnboardingOpen] =
    useState(false);

  const [isAuthLoading, setIsAuthLoading] =
    useState(true);

  const [onboardingMode, setOnboardingMode] =
    useState<"first-login" | "group-only">(
      "first-login",
    );

  const [onboardingRole, setOnboardingRole] =
    useState<GroupRole | undefined>(
      undefined,
    );

  const [
    isLogoutConfirmOpen,
    setIsLogoutConfirmOpen,
  ] = useState(false);

  const [
    isDeleteConfirmOpen,
    setIsDeleteConfirmOpen,
  ] = useState(false);

    const [
    isDiscardConfirmOpen,
    setIsDiscardConfirmOpen,
  ] = useState(false);

  const [
    pendingDiscardAction,
    setPendingDiscardAction,
  ] = useState<(() => void) | null>(
    null,
  );

  const [adminMembers, setAdminMembers] =
  useState<AdminMember[]>([]);

  const [
  memberListMode,
  setMemberListMode,
] = useState<"all" | "generation">("all");

const [
  generationInput,
  setGenerationInput,
] = useState("");

const [
  selectedGeneration,
  setSelectedGeneration,
] = useState("");

const [
  selectedMember,
  setSelectedMember,
] = useState<AdminMember | null>(null);

const [
  currentAuthUserId,
  setCurrentAuthUserId,
] = useState("");

const [
  selectedAdminUserId,
  setSelectedAdminUserId,
] = useState("");

const [
  isAdminActionLoading,
  setIsAdminActionLoading,
] = useState(false);

const [
  isRelinquishConfirmOpen,
  setIsRelinquishConfirmOpen,
] = useState(false);

const [adminActionError, setAdminActionError] =
  useState("");

    useEffect(() => {
    let isCancelled = false;

    const applyLoggedOutState = () => {
      setStoredLoginState(false);
      setIsAuthenticated(false);
      setIsOnboardingOpen(true);
      setOnboardingMode("first-login");
      setOnboardingRole(undefined);
    };

    const restoreSessionUser = async (
      userId: string,
      userEmail: string,
    ) => {
      const {
        data: profile,
        error: profileError,
      } = await supabase
        .from("profiles")
        .select(
          `
  name,
  gender,
  birthday,
  university,
  department,
  grade,
  generation,
  address,
  introduction,
  avatar_url
`,
        )
        .eq("id", userId)
        .single();

      if (
        profileError ||
        !profile
      ) {
        console.error(
          "プロフィール復元エラー:",
          profileError,
        );

        return false;
      }

      const {
        data: membershipRows,
        error: membershipsError,
      } = await supabase
        .from("group_members")
        .select("group_id, role")
        .eq("user_id", userId);

      if (membershipsError) {
        console.error(
          "所属グループ復元エラー:",
          membershipsError,
        );

        return false;
      }

      const memberships: AppUser["groups"] =
        (membershipRows ?? []).map(
          (row) => ({
            groupId:
              row.group_id,
            role:
              row.role as GroupRole,
          }),
        );

      const groupIds =
        memberships.map(
          (membership) =>
            membership.groupId,
        );

      let restoredGroups:
        CircleGroup[] = [];

      if (groupIds.length > 0) {
        const {
          data: groupRows,
          error: groupsError,
        } = await supabase
          .from("groups")
          .select(
            `
              id,
              name,
              description,
              invite_code,
              created_at
            `,
          )
          .in("id", groupIds);

        if (groupsError) {
          console.error(
            "グループ情報復元エラー:",
            groupsError,
          );

          return false;
        }

        restoredGroups =
          (groupRows ?? []).map(
            (group) => ({
              id:
                group.id,
              name:
                group.name,
              description:
                group.description ?? "",
              inviteCode:
                group.invite_code ?? "",
              createdAt:
                group.created_at,
            }),
          );
      }

      const previousUser =
        loadStoredUser();

      const canReuseActiveGroup =
        previousUser?.email
          .toLowerCase() ===
          userEmail.toLowerCase() &&
        memberships.some(
          (membership) =>
            membership.groupId ===
            previousUser.activeGroupId,
        );

      const activeGroupId =
        canReuseActiveGroup
          ? previousUser?.activeGroupId ??
            ""
          : memberships[0]?.groupId ??
            "";

      const restoredUser: AppUser = {
        name:
          profile.name ?? "",
        email:
          userEmail,
        gender:
          profile.gender as Gender,
        birthday:
          profile.birthday ?? "",
        university:
          profile.university ?? "",
        facultyDepartment:
          profile.department ?? "",
        grade:
          profile.grade ?? "",
        generation:
          String(
            profile.generation ?? "",
          ),
        address:
          profile.address ?? "",
        introduction:
  profile.introduction ?? "",
avatarUrl:
  profile.avatar_url ?? "",
groups:
  memberships,
        activeGroupId,
      };

      if (isCancelled) {
        return false;
      }

      saveStoredGroups(
        restoredGroups,
      );

      saveStoredUser(
        restoredUser,
      );

      setLoggedInUser(
        restoredUser,
      );

      setCurrentAuthUserId(
        userId,
      );

      return true;
    };

    const checkInitialSession = async () => {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (isCancelled) {
        return;
      }

      if (error) {
        console.error(
          "セッション確認エラー:",
          error,
        );

        applyLoggedOutState();
        setIsAuthLoading(false);
        return;
      }

      if (!session) {
        applyLoggedOutState();
        setIsAuthLoading(false);
        return;
      }

      const restored =
        await restoreSessionUser(
          session.user.id,
          session.user.email ?? "",
        );

      if (isCancelled) {
        return;
      }

      if (!restored) {
        setIsAuthenticated(false);
        setIsOnboardingOpen(true);
        setIsAuthLoading(false);
        return;
      }

      setStoredLoginState(true);
      setIsAuthenticated(true);
      setIsOnboardingOpen(false);
      setIsAuthLoading(false);
    };

    void checkInitialSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (isCancelled) {
          return;
        }

        if (
          event === "SIGNED_OUT" ||
          session === null
        ) {
          applyLoggedOutState();
          setIsAuthLoading(false);
        }
      },
    );

    return () => {
      isCancelled = true;
      subscription.unsubscribe();
    };
  }, []);

    const [profileDraft, setProfileDraft] =
  useState({
    name: loggedInUser?.name ?? "",
    gender:
      loggedInUser?.gender ??
      ("" as Gender | ""),
    birthday:
      loggedInUser?.birthday ?? "",
    university:
      loggedInUser?.university ?? "",
    facultyDepartment:
      loggedInUser?.facultyDepartment ?? "",
    grade:
      loggedInUser?.grade ?? "",
    generation:
      loggedInUser?.generation ?? "",
    address:
      loggedInUser?.address ?? "",
    introduction:
      loggedInUser?.introduction ?? "",
    avatarUrl:
      loggedInUser?.avatarUrl ?? "",
  });

const [
  profileAvatarFile,
  setProfileAvatarFile,
] = useState<File | null>(null);

  const storedGroups = loadStoredGroups();

  const activeGroup = storedGroups.find(
    (group) =>
      group.id ===
      loggedInUser?.activeGroupId,
  );

  const activeMembership =
    loggedInUser?.groups.find(
      (membership) =>
        membership.groupId ===
        loggedInUser.activeGroupId,
    );

  const currentMember: Member = {
  id: 1,
  name: loggedInUser?.name ?? "",
  gender:
    loggedInUser?.gender ?? "male",
  birthday:
    loggedInUser?.birthday ?? "",
  university:
    loggedInUser?.university ?? "",
  facultyDepartment:
    loggedInUser?.facultyDepartment ?? "",
  grade:
    loggedInUser?.grade ?? "未設定",
  introduction:
    loggedInUser?.introduction ?? "",
  role:
    activeMembership?.role ?? "member",
};

  const isAdmin =
    currentMember.role === "admin";

  const adminCount = adminMembers.filter(
  (member) => member.role === "admin",
).length;

const adminCandidates = adminMembers.filter(
  (member) => member.role === "member",
);

  const [schedules, setSchedules] =
    useState<Schedule[]>(initialSchedules);

  useEffect(() => {
  let isCancelled = false;

  const loadSchedules = async () => {
    if (
      !isAuthenticated ||
      !activeGroup?.id
    ) {
      setSchedules([]);
      return;
    }

    const { data, error } = await supabase
      .from("schedules")
      .select(`
        id,
        title,
        event_date,
        start_time,
        end_time,
        location,
        description,
        response_start,
        response_deadline
      `)
      .eq("group_id", activeGroup.id)
      .order("event_date", {
        ascending: true,
      })
      .order("start_time", {
        ascending: true,
      });

    if (error) {
      console.error(
        "予定読み込みエラー:",
        error,
      );

      if (!isCancelled) {
        alert(
          "予定を読み込めませんでした。",
        );
      }

      return;
    }

    if (isCancelled) {
      return;
    }

    const loadedSchedules = (
      (data ?? []) as ScheduleDatabaseRow[]
    ).map(mapScheduleRow);

    setSchedules(loadedSchedules);
  };

  void loadSchedules();

  return () => {
    isCancelled = true;
  };
}, [
  isAuthenticated,
  activeGroup?.id,
]);

    const [isScheduleFormOpen, setIsScheduleFormOpen] =
    useState(false);

  const [
    isScheduleFormDirty,
    setIsScheduleFormDirty,
  ] = useState(false);

  const [
    isProfileEditing,
    setIsProfileEditing,
  ] = useState(false);

    const [selectedMenu, setSelectedMenu] =
    useState<MenuName>("予定");

  useEffect(() => {
    if (
      !isAuthenticated ||
      !loggedInUser
    ) {
      return;
    }

    const needsProfileCompletion =
      !loggedInUser.generation?.trim() ||
      !loggedInUser.address?.trim();

    if (needsProfileCompletion) {
      setSelectedMenu(
        "マイページ",
      );
    }
  }, [
    isAuthenticated,
    loggedInUser,
  ]);

  const [scheduleFilter, setScheduleFilter] =
    useState<ScheduleFilter>("すべて");

  const [calendarMonth, setCalendarMonth] = useState(
    () => {
      const today = new Date();

      return new Date(
        today.getFullYear(),
        today.getMonth(),
        1,
      );
    },
  );

  const [selectedDate, setSelectedDate] =
    useState(() => {
      const today = new Date();

      return createDateString(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
      );
    });

  const [selectedSchedule, setSelectedSchedule] =
    useState<Schedule | null>(null);

  const [editingSchedule, setEditingSchedule] =
    useState<Schedule | null>(null);

  const [attendanceRecords, setAttendanceRecords] =
    useState<Record<number, AttendanceRecord[]>>(
      initialAttendanceRecords,
    );

    useEffect(() => {
    if (!loggedInUser) {
      return;
    }

    setProfileDraft({
  name: loggedInUser.name,
  gender:
    loggedInUser.gender ?? "",
  birthday:
    loggedInUser.birthday ?? "",
  university:
    loggedInUser.university ?? "",
  facultyDepartment:
    loggedInUser.facultyDepartment ?? "",
  grade:
    loggedInUser.grade ?? "",
  generation:
    loggedInUser.generation ?? "",
  address:
    loggedInUser.address ?? "",
  introduction:
    loggedInUser.introduction ?? "",
  avatarUrl:
    loggedInUser.avatarUrl ?? "",
  });
  }, [loggedInUser]);

    const resetProfileDraft = () => {
    if (!loggedInUser) {
      return;
    }

    setProfileDraft({
  name: loggedInUser.name,
  gender:
    loggedInUser.gender ?? "",
  birthday:
    loggedInUser.birthday ?? "",
  university:
    loggedInUser.university ?? "",
  facultyDepartment:
    loggedInUser.facultyDepartment ?? "",
  grade:
    loggedInUser.grade ?? "",
  generation:
    loggedInUser.generation ?? "",
  address:
    loggedInUser.address ?? "",
  introduction:
    loggedInUser.introduction ?? "",
  avatarUrl:
    loggedInUser.avatarUrl ?? "",
});

setProfileAvatarFile(null);
  };

  const isProfileDirty =
  isProfileEditing &&
  loggedInUser !== null &&
  (
    profileDraft.name !==
      loggedInUser.name ||
    profileDraft.gender !==
      (loggedInUser.gender ?? "") ||
    profileDraft.birthday !==
      (loggedInUser.birthday ?? "") ||
    profileDraft.university !==
      (loggedInUser.university ?? "") ||
    profileDraft.facultyDepartment !==
      (loggedInUser.facultyDepartment ?? "") ||
    profileDraft.grade !==
      (loggedInUser.grade ?? "") ||
    profileDraft.generation !==
      (loggedInUser.generation ?? "") ||
    profileDraft.address !==
      (loggedInUser.address ?? "") ||
    profileDraft.introduction !==
      (loggedInUser.introduction ?? "") ||
    profileDraft.avatarUrl !==
      (loggedInUser.avatarUrl ?? "") ||
    profileAvatarFile !== null
  );

  const [selectedAttendance, setSelectedAttendance] =
    useState<AttendanceStatus>("未回答");

  const [selectedComment, setSelectedComment] =
    useState("");

  const [successMessage, setSuccessMessage] =
    useState("");

  const [currentTime, setCurrentTime] =
    useState(() => Date.now());

  useEffect(() => {
    const timerId = window.setInterval(
      () => {
        setCurrentTime(Date.now());
      },
      1000,
    );

    return () => {
      window.clearInterval(timerId);
    };
  }, []);

  useEffect(() => {
  let isCancelled = false;

  const loadAdminMembers = async () => {
    if (
      !isAuthenticated ||
      !activeGroup?.id
    ) {
      setAdminMembers([]);
      setCurrentAuthUserId("");
      setSelectedAdminUserId("");
      return;
    }

    setAdminActionError("");

    const {
      data: authUserData,
      error: authUserError,
    } = await supabase.auth.getUser();

    if (
      authUserError ||
      !authUserData.user
    ) {
      console.error(authUserError);

      if (!isCancelled) {
        setAdminActionError(
          "ログインユーザーを確認できませんでした。",
        );
      }

      return;
    }

    const { data, error } = await supabase
  .from("group_members")
  .select(
    `
      user_id,
      role,
    profiles!group_members_user_id_fkey (
  name,
  gender,
  birthday,
  university,
  department,
  grade,
  generation,
  address,
  introduction,
  avatar_url
)
    `,
  )
  .eq("group_id", activeGroup.id);

    if (error) {
      console.error(error);

      if (!isCancelled) {
        setAdminActionError(
          "メンバー情報を読み込めませんでした。",
        );
      }

      return;
    }

    const rows =
      (data ?? []) as unknown as
      AdminMemberDatabaseRow[];

    const loadedMembers = rows.flatMap(
      (row): AdminMember[] => {
        const profile = Array.isArray(
          row.profiles,
        )
          ? row.profiles[0]
          : row.profiles;

        if (!profile) {
          return [];
        }

        return [
  {
    userId: row.user_id,
    name: profile.name,
    gender: profile.gender,
    birthday: profile.birthday,
    university: profile.university,
    facultyDepartment:
      profile.department,
    grade: profile.grade,
    generation: String(
      profile.generation ?? "",
    ),
    address:
      profile.address ?? "",
    introduction:
      profile.introduction ?? "",
    avatarUrl:
      profile.avatar_url ?? "",
    role: row.role,
  },
];
      },
    );

    if (isCancelled) {
      return;
    }

    setCurrentAuthUserId(
      authUserData.user.id,
    );

    setAdminMembers(loadedMembers);

    const currentProfile =
  loadedMembers.find(
    (member) =>
      member.userId ===
      authUserData.user.id,
  );

if (currentProfile) {
  setLoggedInUser(
    (currentUser) => {
      if (!currentUser) {
        return currentUser;
      }

      const syncedUser: AppUser = {
  ...currentUser,
  name:
    currentProfile.name,
  gender:
    currentProfile.gender,
  birthday:
    currentProfile.birthday,
  university:
    currentProfile.university,
  facultyDepartment:
    currentProfile.facultyDepartment,
  grade:
    currentProfile.grade,
  generation:
    currentProfile.generation,
  address:
    currentProfile.address,
  introduction:
    currentProfile.introduction,
  avatarUrl:
    currentProfile.avatarUrl,
};

      saveStoredUser(
        syncedUser,
      );

      return syncedUser;
    },
  );
}
  };

  void loadAdminMembers();

  return () => {
    isCancelled = true;
  };
}, [
  isAuthenticated,
  activeGroup?.id,
]);

useEffect(() => {
  let isCancelled = false;

  const loadAttendanceRecords = async () => {
    if (
      !isAuthenticated ||
      !activeGroup?.id ||
      schedules.length === 0 ||
      adminMembers.length === 0
    ) {
      setAttendanceRecords({});
      return;
    }

    const scheduleIds = schedules.map(
      (schedule) => schedule.id,
    );

    const { data, error } = await supabase
      .from("attendance_records")
      .select(`
        schedule_id,
        user_id,
        status,
        comment
      `)
      .in("schedule_id", scheduleIds);

    if (error) {
      console.error(
        "出欠読み込みエラー:",
        error,
      );

      if (!isCancelled) {
        alert(
          "出欠情報を読み込めませんでした。",
        );
      }

      return;
    }

    if (isCancelled) {
      return;
    }

    const rows =
      (data ?? []) as AttendanceDatabaseRow[];

    const loadedRecords =
      Object.fromEntries(
        schedules.map((schedule) => {
          const answersByUserId = new Map(
            rows
              .filter(
                (row) =>
                  Number(row.schedule_id) ===
                  schedule.id,
              )
              .map((row) => [
                row.user_id,
                row,
              ]),
          );

          const records =
            createDefaultAttendanceRecords(
              adminMembers,
            ).map((record) => {
              const answer =
                answersByUserId.get(
                  record.memberId,
                );

              if (!answer) {
                return record;
              }

              return {
                ...record,
                status: answer.status,
                comment:
                  answer.comment ?? "",
              };
            });

          return [
            schedule.id,
            records,
          ] as const;
        }),
      ) as Record<
        number,
        AttendanceRecord[]
      >;

    setAttendanceRecords(
      loadedRecords,
    );
  };

  void loadAttendanceRecords();

  return () => {
    isCancelled = true;
  };
}, [
  isAuthenticated,
  activeGroup?.id,
  schedules,
  adminMembers,
]);

useEffect(() => {
  if (
    !selectedSchedule ||
    !currentAuthUserId
  ) {
    return;
  }

  const myRecord =
    attendanceRecords[
      selectedSchedule.id
    ]?.find(
      (record) =>
        record.memberId ===
        currentAuthUserId,
    );

  setSelectedAttendance(
    myRecord?.status ?? "未回答",
  );

  setSelectedComment(
    myRecord?.comment ?? "",
  );
}, [
  selectedSchedule,
  currentAuthUserId,
  attendanceRecords,
]);

    const completeOnboarding = (
    user: AppUser,
  ) => {
    saveStoredUser(user);
    setStoredLoginState(true);

    setLoggedInUser(user);
    setIsAuthenticated(true);
    setIsOnboardingOpen(false);
    setOnboardingMode("first-login");
    setOnboardingRole(undefined);

    const needsProfileCompletion =
      !user.generation?.trim() ||
      !user.address?.trim();

    setSelectedMenu(
      needsProfileCompletion
        ? "マイページ"
        : "予定",
    );

    window.scrollTo({
      top: 0,
    });
  };

  const openGroupOnboarding = (
    role: GroupRole,
  ) => {
    setOnboardingMode("group-only");
    setOnboardingRole(role);
    setIsOnboardingOpen(true);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

    const logout = async () => {
    const { error } =
      await supabase.auth.signOut({
        scope: "local",
      });

    if (error) {
      console.error(
        "ログアウトエラー:",
        error,
      );

      alert(
        "ログアウトできませんでした。",
      );

      return;
    }

    setIsLogoutConfirmOpen(false);
    setStoredLoginState(false);
    setIsAuthenticated(false);
    setOnboardingMode("first-login");
    setOnboardingRole(undefined);
    setIsOnboardingOpen(true);

    window.scrollTo({
      top: 0,
    });
  };

  const grantAdminRole = async () => {
  if (
    !activeGroup ||
    !selectedAdminUserId ||
    !isAdmin
  ) {
    setAdminActionError(
      "管理者にするメンバーを選択してください。",
    );
    return;
  }

  const selectedMember =
    adminCandidates.find(
      (member) =>
        member.userId ===
        selectedAdminUserId,
    );

  setIsAdminActionLoading(true);
  setAdminActionError("");

  const { error } = await supabase.rpc(
    "grant_circle_admin",
    {
      target_group_id: activeGroup.id,
      target_user_id:
        selectedAdminUserId,
    },
  );

  if (error) {
    console.error(error);

    setAdminActionError(
      "管理者権限を付与できませんでした。",
    );
    setIsAdminActionLoading(false);
    return;
  }

  setAdminMembers((currentMembers) =>
    currentMembers.map((member) =>
      member.userId ===
      selectedAdminUserId
        ? {
          ...member,
          role: "admin",
        }
        : member,
    ),
  );

  setSelectedAdminUserId("");
  setIsAdminActionLoading(false);

  setSuccessMessage(
    `${selectedMember?.name ?? "選択したメンバー"}に管理者権限を付与しました`,
  );
};

const relinquishAdminRole = async () => {
  if (
    !activeGroup ||
    !loggedInUser ||
    !currentAuthUserId ||
    !isAdmin
  ) {
    setAdminActionError(
      "管理者権限を確認できませんでした。",
    );
    setIsRelinquishConfirmOpen(false);
    return;
  }

  setIsAdminActionLoading(true);
  setAdminActionError("");

  const { data, error } = await supabase.rpc(
    "relinquish_circle_admin",
    {
      target_group_id: activeGroup.id,
    },
  );

  if (error) {
    console.error(error);

    setAdminActionError(
      "管理者権限を手放せませんでした。",
    );
    setIsAdminActionLoading(false);
    setIsRelinquishConfirmOpen(false);
    return;
  }

  const groupWasDeleted = data === true;

  if (groupWasDeleted) {
    const remainingMemberships =
      loggedInUser.groups.filter(
        (membership) =>
          membership.groupId !==
          activeGroup.id,
      );

    const nextActiveGroupId =
      remainingMemberships[0]?.groupId ?? "";

    const updatedUser: AppUser = {
      ...loggedInUser,
      groups: remainingMemberships,
      activeGroupId:
        nextActiveGroupId,
    };

    const nextStoredGroups =
      loadStoredGroups().filter(
        (group) =>
          group.id !== activeGroup.id,
      );

    saveStoredGroups(nextStoredGroups);
    saveStoredUser(updatedUser);
    setLoggedInUser(updatedUser);
    setAdminMembers([]);
    setSelectedAdminUserId("");

    setSuccessMessage(
      "グループを削除しました",
    );
  } else {
    const updatedMemberships =
      loggedInUser.groups.map(
        (membership) =>
          membership.groupId ===
            activeGroup.id
            ? {
              ...membership,
              role: "member" as GroupRole,
            }
            : membership,
      );

    const updatedUser: AppUser = {
      ...loggedInUser,
      groups: updatedMemberships,
    };

    saveStoredUser(updatedUser);
    setLoggedInUser(updatedUser);

    setAdminMembers(
      (currentMembers) =>
        currentMembers.map((member) =>
          member.userId ===
          currentAuthUserId
            ? {
              ...member,
              role: "member",
            }
            : member,
        ),
    );

    setSuccessMessage(
      "管理者権限を手放しました",
    );
  }

  setIsAdminActionLoading(false);
  setIsRelinquishConfirmOpen(false);
};

  const uploadProfileAvatar = async (
  userId: string,
  file: File,
): Promise<string | null> => {
  const avatarPath =
    `${userId}/avatar`;

  const { error } =
    await supabase.storage
      .from("avatars")
      .upload(
        avatarPath,
        file,
        {
          upsert: true,
          contentType: file.type,
          cacheControl: "0",
        },
      );

  if (error) {
    console.error(
      "プロフィール画像アップロードエラー:",
      error,
    );

    alert(
      "プロフィール画像を保存できませんでした。",
    );

    return null;
  }

  const { data } =
    supabase.storage
      .from("avatars")
      .getPublicUrl(
        avatarPath,
      );

  return `${data.publicUrl}?v=${Date.now()}`;
};

const saveProfile = async () => {
  if (!loggedInUser) {
    return;
  }
  if (!loggedInUser) {
    return;
  }

  if (!profileDraft.name.trim()) {
    alert("名前を入力してください。");
    return;
  }

  if (!profileDraft.gender) {
    alert("性別を選択してください。");
    return;
  }

  if (!profileDraft.birthday) {
    alert("誕生日を入力してください。");
    return;
  }

  const birthdayDate = new Date(
    `${profileDraft.birthday}T00:00:00`,
  );

  if (birthdayDate > new Date()) {
    alert("正しい誕生日を入力してください。");
    return;
  }

  if (!profileDraft.university.trim()) {
    alert("大学名を入力してください。");
    return;
  }

  if (
    !profileDraft.facultyDepartment.trim()
  ) {
    alert("学部・学科を入力してください。");
    return;
  }

    if (!profileDraft.grade) {
    alert("学年を選択してください。");
    return;
  }

  if (!profileDraft.generation.trim()) {
    alert(
      "何期生か入力してください。",
    );
    return;
  }

  if (
    !/^\d+$/.test(
      profileDraft.generation,
    ) ||
    Number(
      profileDraft.generation,
    ) < 1
  ) {
    alert(
      "何期生かを数字で入力してください。",
    );
    return;
  }

  if (!profileDraft.address.trim()) {
    alert(
      "住所を入力してください。",
    );
    return;
  }

  if (!currentAuthUserId) {
  alert(
    "ログインユーザーを確認できませんでした。",
  );
  return;
}

let nextAvatarUrl =
  loggedInUser.avatarUrl ?? "";

if (profileAvatarFile) {
  const uploadedAvatarUrl =
    await uploadProfileAvatar(
      currentAuthUserId,
      profileAvatarFile,
    );

  if (!uploadedAvatarUrl) {
    return;
  }

  nextAvatarUrl =
    uploadedAvatarUrl;
}

  const normalizedProfile = {
  name: profileDraft.name.trim(),
  gender:
    profileDraft.gender as Gender,
  birthday:
    profileDraft.birthday,
  university:
    profileDraft.university.trim(),
  facultyDepartment:
    profileDraft.facultyDepartment.trim(),
  grade:
    profileDraft.grade,
  generation:
    profileDraft.generation.trim(),
  address:
    profileDraft.address.trim(),
  introduction:
    profileDraft.introduction.trim(),
  avatarUrl:
    nextAvatarUrl,
};

  const {
    data: updatedProfile,
    error: updateError,
  } = await supabase
    .from("profiles")
    .update({
      name: normalizedProfile.name,
      gender:
        normalizedProfile.gender,
      birthday:
        normalizedProfile.birthday,
      university:
        normalizedProfile.university,
            department:
        normalizedProfile.facultyDepartment,
      grade:
        normalizedProfile.grade,
      generation:
        Number(
          normalizedProfile.generation,
        ),
      address:
        normalizedProfile.address,
      introduction:
        normalizedProfile.introduction,
      avatar_url:
        normalizedProfile.avatarUrl || null,
    })
    .eq("id", currentAuthUserId)
    .select("id")
    .single();

  if (
    updateError ||
    !updatedProfile
  ) {
    console.error(
      "プロフィール更新エラー:",
      updateError,
    );

    alert(
      "プロフィールを保存できませんでした。",
    );
    return;
  }

  const updatedUser: AppUser = {
    ...loggedInUser,
    ...normalizedProfile,
  };

  saveStoredUser(updatedUser);
  setLoggedInUser(updatedUser);
    setProfileDraft(
  normalizedProfile,
);

setProfileAvatarFile(null);
setIsProfileEditing(false);

  setAdminMembers(
  (currentMembers) =>
    currentMembers.map((member) =>
      member.userId ===
        currentAuthUserId
        ? {
          ...member,
          name:
            normalizedProfile.name,
          gender:
            normalizedProfile.gender,
          birthday:
            normalizedProfile.birthday,
          university:
            normalizedProfile.university,
          facultyDepartment:
            normalizedProfile.facultyDepartment,
          grade:
            normalizedProfile.grade,
          generation:
            normalizedProfile.generation,
          address:
            normalizedProfile.address,
          introduction:
            normalizedProfile.introduction,
          avatarUrl:
            normalizedProfile.avatarUrl,
        }
        : member,
    ),
);

  setAttendanceRecords(
    (currentRecords) =>
      Object.fromEntries(
        Object.entries(
          currentRecords,
        ).map(
          ([
            scheduleId,
            records,
          ]) => [
            Number(scheduleId),
            records.map((record) =>
              record.memberId ===
                currentAuthUserId
                ? {
                  ...record,
                  name:
                    normalizedProfile.name,
                  gender:
                    normalizedProfile.gender,
                }
                : record,
            ),
          ],
        ),
      ) as Record<
        number,
        AttendanceRecord[]
      >,
  );

  setSuccessMessage(
    "プロフィールを保存しました",
  );
};

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();

    const firstWeekday = new Date(year, month, 1).getDay();
    const lastDay = new Date(
      year,
      month + 1,
      0,
    ).getDate();

    const emptyDays = Array.from(
      { length: firstWeekday },
      () => null,
    );

    const days = Array.from(
      { length: lastDay },
      (_, index) => index + 1,
    );

    return [...emptyDays, ...days];
  }, [calendarMonth]);

  const publishedSchedules = schedules.filter(
    (schedule) =>
      currentTime >=
      new Date(
        schedule.responseStart,
      ).getTime(),
  );

  const selectedSchedules =
    publishedSchedules.filter(
      (schedule) =>
        schedule.date === selectedDate,
    );

  const visibleSchedules =
    publishedSchedules.filter(
      (schedule) =>
        currentTime <
        getScheduleEndTime(schedule),
    );

  const canAnswerAttendance =
    selectedSchedule !== null &&
    isAttendancePeriodOpen(
      selectedSchedule,
      currentTime,
    );

  const selectedScheduleRecords = selectedSchedule
  ? attendanceRecords[selectedSchedule.id] ??
  createDefaultAttendanceRecords(
    adminMembers,
  )
  : [];

  const monthTitle = new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "long",
  }).format(calendarMonth);

  const getMyAttendance = (scheduleId: number) => {
  return attendanceRecords[scheduleId]?.find(
    (record) =>
      record.memberId === currentAuthUserId,
  );
};

  const getMyStatus = (
    scheduleId: number,
  ): AttendanceStatus => {
    return (
      getMyAttendance(scheduleId)?.status ?? "未回答"
    );
  };

    const savedAttendance =
    selectedSchedule
      ? getMyAttendance(
        selectedSchedule.id,
      )
      : undefined;

  const isAttendanceDirty =
    selectedSchedule !== null &&
    canAnswerAttendance &&
    (
      selectedAttendance !==
        (savedAttendance?.status ?? "未回答") ||
      selectedComment !==
        (savedAttendance?.comment ?? "")
    );

  const attendingScheduleCount =
  visibleSchedules.filter(
    (schedule) =>
      getMyStatus(schedule.id) === "出席",
  ).length;

const unansweredScheduleCount =
  visibleSchedules.filter(
    (schedule) =>
      getMyStatus(schedule.id) === "未回答",
  ).length;

const scheduleFilterOptions: {
  label: ScheduleFilter;
  count: number;
}[] = [
  {
    label: "すべて",
    count: visibleSchedules.length,
  },
  {
    label: "出席予定",
    count: attendingScheduleCount,
  },
  {
    label: "未回答",
    count: unansweredScheduleCount,
  },
];

const filteredVisibleSchedules =
  visibleSchedules.filter((schedule) => {
    const myStatus = getMyStatus(
      schedule.id,
    );

    if (scheduleFilter === "出席予定") {
      return myStatus === "出席";
    }

    if (scheduleFilter === "未回答") {
      return myStatus === "未回答";
    }

    return true;
  });

  const displayedMembers =
  memberListMode === "all"
    ? adminMembers
    : selectedGeneration
      ? adminMembers.filter(
        (member) =>
          member.generation ===
          selectedGeneration,
      )
      : [];

  const moveMonth = (amount: number) => {
    const newMonth = new Date(
      calendarMonth.getFullYear(),
      calendarMonth.getMonth() + amount,
      1,
    );

    setCalendarMonth(newMonth);

    setSelectedDate(
      createDateString(
        newMonth.getFullYear(),
        newMonth.getMonth(),
        1,
      ),
    );
  };

  const addSchedule = async (
  data: NewScheduleData,
) => {
  if (!isAdmin) {
    alert(
      "予定を追加できるのは管理者だけです。",
    );
    setIsScheduleFormOpen(false);
    return;
  }

  if (!activeGroup?.id) {
    alert(
      "所属グループを確認できませんでした。",
    );
    return;
  }

  const {
    data: authUserData,
    error: authUserError,
  } = await supabase.auth.getUser();

  if (
    authUserError ||
    !authUserData.user
  ) {
    console.error(authUserError);

    alert(
      "ログインユーザーを確認できませんでした。",
    );
    return;
  }

  const {
    data: insertedRow,
    error,
  } = await supabase
    .from("schedules")
    .insert({
      group_id: activeGroup.id,
      created_by:
        authUserData.user.id,
      ...createScheduleDatabaseValues(
        data,
      ),
    })
    .select(`
      id,
      title,
      event_date,
      start_time,
      end_time,
      location,
      description,
      response_start,
      response_deadline
    `)
    .single();

  if (error || !insertedRow) {
    console.error(
      "予定登録エラー:",
      error,
    );

    alert(
      "予定を登録できませんでした。",
    );
    return;
  }

  const newSchedule = mapScheduleRow(
    insertedRow as ScheduleDatabaseRow,
  );

  setSchedules((currentSchedules) =>
    [...currentSchedules, newSchedule].sort(
      (scheduleA, scheduleB) =>
        new Date(
          `${scheduleA.date}T${scheduleA.startTime}`,
        ).getTime() -
        new Date(
          `${scheduleB.date}T${scheduleB.startTime}`,
        ).getTime(),
    ),
  );

  setAttendanceRecords(
    (currentRecords) => ({
      ...currentRecords,
      [newSchedule.id]:
        createDefaultAttendanceRecords(
  adminMembers,
),
    }),
  );

  const newScheduleDate = new Date(
    `${newSchedule.date}T00:00:00`,
  );

  setCalendarMonth(
    new Date(
      newScheduleDate.getFullYear(),
      newScheduleDate.getMonth(),
      1,
    ),
  );

    setSelectedDate(newSchedule.date);
  setSelectedMenu("予定");
  setScheduleFilter("すべて");
  setSelectedSchedule(null);
  setIsScheduleFormOpen(false);
  setIsScheduleFormDirty(false);

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });

  setSuccessMessage(
    "予定を登録しました",
  );
};

    const requestDiscardChanges = (
    hasChanges: boolean,
    action: () => void,
  ) => {
    if (!hasChanges) {
      action();
      return;
    }

    setPendingDiscardAction(
      () => action,
    );
    setIsDiscardConfirmOpen(true);
  };

  const cancelDiscardChanges = () => {
    setIsDiscardConfirmOpen(false);
    setPendingDiscardAction(null);
  };

  const confirmDiscardChanges = () => {
    const action =
      pendingDiscardAction;

    setIsDiscardConfirmOpen(false);
    setPendingDiscardAction(null);

    action?.();
  };

  const openScheduleEdit = (
    schedule: Schedule,
  ) => {
    if (!isAdmin) {
      return;
    }

        setIsScheduleFormDirty(false);
    setEditingSchedule(schedule);
    setSelectedSchedule(null);
    setIsScheduleFormOpen(true);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

    const closeScheduleForm = () => {
    requestDiscardChanges(
      isScheduleFormDirty,
      () => {
        setIsScheduleFormOpen(false);
        setIsScheduleFormDirty(false);

        if (editingSchedule) {
          setSelectedSchedule(
            editingSchedule,
          );
        }

        setEditingSchedule(null);

        window.scrollTo({
          top: 0,
          behavior: "smooth",
        });
      },
    );
  };

  const updateSchedule = async (
  data: NewScheduleData,
) => {
  if (
    !editingSchedule ||
    !isAdmin
  ) {
    return;
  }

  if (!activeGroup?.id) {
    alert(
      "所属グループを確認できませんでした。",
    );
    return;
  }

  const {
    data: updatedRow,
    error,
  } = await supabase
    .from("schedules")
    .update(
      createScheduleDatabaseValues(
        data,
      ),
    )
    .eq("id", editingSchedule.id)
    .eq(
      "group_id",
      activeGroup.id,
    )
    .select(`
      id,
      title,
      event_date,
      start_time,
      end_time,
      location,
      description,
      response_start,
      response_deadline
    `)
    .single();

  if (error || !updatedRow) {
    console.error(
      "予定編集エラー:",
      error,
    );

    alert(
      "予定を変更できませんでした。",
    );
    return;
  }

  const updatedSchedule =
    mapScheduleRow(
      updatedRow as ScheduleDatabaseRow,
    );

  setSchedules((currentSchedules) =>
    currentSchedules
      .map((schedule) =>
        schedule.id ===
          updatedSchedule.id
          ? updatedSchedule
          : schedule,
      )
      .sort(
        (scheduleA, scheduleB) =>
          new Date(
            `${scheduleA.date}T${scheduleA.startTime}`,
          ).getTime() -
          new Date(
            `${scheduleB.date}T${scheduleB.startTime}`,
          ).getTime(),
      ),
  );

  const updatedDate = new Date(
    `${updatedSchedule.date}T00:00:00`,
  );

  setCalendarMonth(
    new Date(
      updatedDate.getFullYear(),
      updatedDate.getMonth(),
      1,
    ),
  );

  setSelectedDate(
    updatedSchedule.date,
  );
  setSelectedSchedule(
    updatedSchedule,
  );
    setEditingSchedule(null);
  setIsScheduleFormOpen(false);
  setIsScheduleFormDirty(false);

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });

  setSuccessMessage(
    "変更を保存しました",
  );
};

  const deleteSchedule = async () => {
  if (
    !editingSchedule ||
    !isAdmin
  ) {
    return;
  }

  if (!activeGroup?.id) {
    alert(
      "所属グループを確認できませんでした。",
    );
    return;
  }

  const deletingScheduleId =
    editingSchedule.id;

  const { error } = await supabase
    .from("schedules")
    .delete()
    .eq(
      "id",
      deletingScheduleId,
    )
    .eq(
      "group_id",
      activeGroup.id,
    );

  if (error) {
    console.error(
      "予定削除エラー:",
      error,
    );

    alert(
      "予定を削除できませんでした。",
    );
    return;
  }

  setSchedules((currentSchedules) =>
    currentSchedules.filter(
      (schedule) =>
        schedule.id !==
        deletingScheduleId,
    ),
  );

  setAttendanceRecords(
    (currentRecords) => {
      const nextRecords = {
        ...currentRecords,
      };

      delete nextRecords[
        deletingScheduleId
      ];

      return nextRecords;
    },
  );

  setIsDeleteConfirmOpen(false);
  setIsScheduleFormOpen(false);
  setIsScheduleFormDirty(false);
  setEditingSchedule(null);
  setSelectedSchedule(null);
  setSelectedMenu("予定");

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });

  setSuccessMessage(
    "削除しました",
  );
};

  const openScheduleDetail = (
  schedule: Schedule,
) => {
  const myRecord =
    attendanceRecords[
      schedule.id
    ]?.find(
      (record) =>
        record.memberId ===
        currentAuthUserId,
    );

  setSelectedSchedule(schedule);

  setSelectedAttendance(
    myRecord?.status ?? "未回答",
  );

  setSelectedComment(
    myRecord?.comment ?? "",
  );

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
};

      const closeScheduleDetail = () => {
  requestDiscardChanges(
    isAttendanceDirty,
    () => {
      setSelectedSchedule(null);
    },
  );
};

const openMemberDetail = (
  member: AdminMember,
) => {
  setSelectedMember(member);

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
};

const closeMemberDetail = () => {
  setSelectedMember(null);

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
};

const openProfileEdit = () => {
    resetProfileDraft();
    setIsProfileEditing(true);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

    const closeProfileEdit = () => {
    requestDiscardChanges(
      isProfileDirty,
      () => {
        resetProfileDraft();
        setIsProfileEditing(false);

        window.scrollTo({
          top: 0,
          behavior: "smooth",
        });
      },
    );
  };

  const saveAttendance = async () => {
  if (!selectedSchedule) {
    return;
  }

  if (
    !isAttendancePeriodOpen(
      selectedSchedule,
      Date.now(),
    )
  ) {
    alert(
      "現在は出欠回答期間外です。",
    );
    return;
  }

  if (
    selectedAttendance === "未回答"
  ) {
    alert(
      "出席・欠席・未定のいずれかを選択してください。",
    );
    return;
  }

  if (!currentAuthUserId) {
    alert(
      "ログインユーザーを確認できませんでした。",
    );
    return;
  }

  const trimmedComment =
    selectedComment.trim();

  const { error } = await supabase
    .from("attendance_records")
    .upsert(
      {
        schedule_id:
          selectedSchedule.id,

        user_id:
          currentAuthUserId,

        status:
          selectedAttendance,

        comment:
          trimmedComment,
      },
      {
        onConflict:
          "schedule_id,user_id",
      },
    );

  if (error) {
    console.error(
      "出欠保存エラー:",
      error,
    );

    alert(
      "出欠回答を保存できませんでした。",
    );
    return;
  }

  const currentProfile =
    adminMembers.find(
      (member) =>
        member.userId ===
        currentAuthUserId,
    );

  const newRecord: AttendanceRecord = {
    memberId:
      currentAuthUserId,

    name:
      currentProfile?.name ??
      loggedInUser?.name ??
      "",

    gender:
      currentProfile?.gender ??
      loggedInUser?.gender ??
      "male",

    status:
      selectedAttendance,

    comment:
      trimmedComment,
  };

  setAttendanceRecords(
    (currentRecords) => {
      const scheduleRecords =
        currentRecords[
          selectedSchedule.id
        ] ??
        createDefaultAttendanceRecords(
          adminMembers,
        );

      const recordExists =
        scheduleRecords.some(
          (record) =>
            record.memberId ===
            currentAuthUserId,
        );

      const updatedRecords =
        recordExists
          ? scheduleRecords.map(
            (record) =>
              record.memberId ===
                currentAuthUserId
                ? newRecord
                : record,
          )
          : [
            ...scheduleRecords,
            newRecord,
          ];

      return {
        ...currentRecords,
        [selectedSchedule.id]:
          updatedRecords,
      };
    },
  );

  setSelectedSchedule(null);
  setIsScheduleFormOpen(false);
  setSelectedMenu("予定");

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });

  setSuccessMessage(
    "回答を保存しました",
  );
};

  const changeMenu = (
  menu: MenuName,
) => {
  const hasUnsavedChanges =
    (
      isScheduleFormOpen &&
      isScheduleFormDirty
    ) ||
    (
      selectedSchedule !== null &&
      isAttendanceDirty
    ) ||
    (
      isProfileEditing &&
      isProfileDirty
    );

  requestDiscardChanges(
    hasUnsavedChanges,
    () => {
      if (isProfileEditing) {
        resetProfileDraft();
      }

      setIsProfileEditing(false);
      setSelectedSchedule(null);
      setSelectedMember(null);
      setEditingSchedule(null);
      setIsScheduleFormOpen(false); 
      setIsScheduleFormDirty(false);
      setSelectedMenu(menu);

      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    },
  );
};

  const handleBackButton = () => {
  if (isScheduleFormOpen) {
    closeScheduleForm();
    return;
  }

  if (selectedSchedule) {
    closeScheduleDetail();
    return;
  }

  if (selectedMember) {
    closeMemberDetail();
    return;
  }

  if (isProfileEditing) {
    closeProfileEdit();
  }
};

  const attendingCount =
    selectedScheduleRecords.filter(
      (record) => record.status === "出席",
    ).length;

  const absentCount = selectedScheduleRecords.filter(
    (record) => record.status === "欠席",
  ).length;

  const undecidedCount =
    selectedScheduleRecords.filter(
      (record) => record.status === "未定",
    ).length;

    if (isAuthLoading) {
    return (
      <div className="app">
        <main className="main">
          <p>ログイン状態を確認しています...</p>
        </main>
      </div>
    );
  }

  if (
    !isAuthenticated ||
    isOnboardingOpen
  ) {
    return (
      <OnboardingFlow
        initialUser={loggedInUser}
        mode={onboardingMode}
        initialRole={onboardingRole}
        onComplete={completeOnboarding}
        onCancel={
          isAuthenticated
            ? () =>
              setIsOnboardingOpen(false)
            : undefined
        }
      />
    );
  }

  return (
    <div className="app">
      <header className="header">
        <p className="app-title">
          サークルスクエア
        </p>

                <h1>
  {isScheduleFormOpen
    ? editingSchedule
      ? "予定を編集"
      : "予定を追加"
    : selectedSchedule
      ? "予定詳細"
      : selectedMember
        ? "メンバー詳細"
        : isProfileEditing
          ? "プロフィールを編集"
          : selectedMenu}
                </h1>
      </header>

      {(
        isScheduleFormOpen ||
        selectedSchedule !== null ||
        selectedMember !== null ||
        isProfileEditing
      ) && (
        <button
          type="button"
          className="fixed-back-button"
          onClick={handleBackButton}
        >
          ‹ 戻る
        </button>
      )}

      <main
  className={`main ${
    isScheduleFormOpen ||
    selectedSchedule !== null ||
    selectedMember !== null ||
    isProfileEditing
      ? "main-with-back-button"
      : ""
  }`}
>
        {isScheduleFormOpen && isAdmin ? (
          <ScheduleForm
            key={
              editingSchedule?.id ??
              "new-schedule"
            }
            mode={
              editingSchedule
                ? "edit"
                : "create"
            }
            initialData={
              editingSchedule
                ? {
                  title:
                    editingSchedule.title,
                  date:
                    editingSchedule.date,
                  startTime:
                    editingSchedule.startTime,
                  endTime:
                    editingSchedule.endTime,
                  location:
                    editingSchedule.location,
                  description:
                    editingSchedule.description,
                  responseStart:
                    editingSchedule.responseStart,
                  responseDeadline:
                    editingSchedule.responseDeadline,
                }
                : undefined
            }
            onSave={
              editingSchedule
                ? updateSchedule
                : addSchedule
            }
            onCancel={closeScheduleForm}
            onDirtyChange={
              setIsScheduleFormDirty
            }
            onDelete={
              editingSchedule
                ? () =>
                  setIsDeleteConfirmOpen(
                    true,
                  )
                : undefined
            }
          />
        ) : selectedSchedule ? (
          <section className="schedule-detail-page">

            <article className="schedule-detail-card">
              <div className="schedule-detail-top">
                <div>
                  <p className="detail-date">
                    {formatScheduleDate(
                      selectedSchedule.date,
                    )}
                  </p>

                  <h2>{selectedSchedule.title}</h2>
                </div>

                <span
                  className={`answer-badge answer-${getMyStatus(
                    selectedSchedule.id,
                  )}`}
                >
                  {getMyStatus(selectedSchedule.id)}
                </span>
              </div>

              <div className="detail-information">
                <div className="detail-information-row">
                  <span className="detail-information-icon">
                    🕒
                  </span>

                  <div>
                    <small>時間</small>
                    <p>
                      {selectedSchedule.startTime}〜
                      {selectedSchedule.endTime}
                    </p>
                  </div>
                </div>

                <div className="detail-information-row">
                  <span className="detail-information-icon">
                    📍
                  </span>

                  <div>
                    <small>場所</small>
                    <p>{selectedSchedule.location}</p>
                  </div>
                </div>

                <div className="detail-information-row">
                  <span className="detail-information-icon">
                    ⏰
                  </span>

                  <div>
                    <small>出欠回答期間</small>

                    <p>
                      {formatDateTime(
                        selectedSchedule.responseStart,
                      )}
                      から
                      <br />
                      {formatDateTime(
                        selectedSchedule.responseDeadline,
                      )}
                      まで
                    </p>
                  </div>
                </div>
              </div>

              <div className="detail-description">
                <h3>予定の詳細</h3>

                <p>
                  {selectedSchedule.description ||
                    "予定の詳細はありません。"}
                </p>
              </div>

              {isAdmin && (
                <button
                  type="button"
                  className="edit-schedule-button"
                  onClick={() =>
                    openScheduleEdit(
                      selectedSchedule,
                    )
                  }
                >
                  予定を編集する
                </button>
              )}
            </article>

            {canAnswerAttendance && (
              <section className="attendance-section">
                <div className="attendance-heading">
                  <div>
                    <p>ATTENDANCE</p>
                    <h2>自分の出欠を回答</h2>
                  </div>

                  <span>
                    現在：
                    {getMyStatus(selectedSchedule.id)}
                  </span>
                </div>

                <div className="attendance-buttons">
                  <button
                    type="button"
                    className={`attendance-button attending ${selectedAttendance === "出席"
                        ? "selected"
                        : ""
                      }`}
                    onClick={() =>
                      setSelectedAttendance("出席")
                    }
                  >
                    <span>✓</span>
                    出席
                  </button>

                  <button
                    type="button"
                    className={`attendance-button absent ${selectedAttendance === "欠席"
                        ? "selected"
                        : ""
                      }`}
                    onClick={() =>
                      setSelectedAttendance("欠席")
                    }
                  >
                    <span>×</span>
                    欠席
                  </button>

                  <button
                    type="button"
                    className={`attendance-button undecided ${selectedAttendance === "未定"
                        ? "selected"
                        : ""
                      }`}
                    onClick={() =>
                      setSelectedAttendance("未定")
                    }
                  >
                    <span>?</span>
                    未定
                  </button>
                </div>

                <label className="attendance-comment-field">
                  <span>コメント（任意）</span>

                  <textarea
                    value={selectedComment}
                    maxLength={100}
                    placeholder="遅刻や欠席理由などを入力できます"
                    onChange={(event) =>
                      setSelectedComment(
                        event.target.value,
                      )
                    }
                  />

                  <small>
                    {selectedComment.length}/100
                  </small>
                </label>

                <button
                  type="button"
                  className="save-attendance-button"
                  onClick={saveAttendance}
                >
                  回答を保存する
                </button>
              </section>
            )}

            <section className="attendance-list-section">

              <div className="attendance-list-heading">
                <div>
                  <p>MEMBER ATTENDANCE</p>
                  <h2>みんなの出欠</h2>
                </div>
              </div>

              <div className="attendance-counts">
                <div className="attendance-count attending-count">
                  <strong>{attendingCount}</strong>
                  <span>出席</span>
                </div>

                <div className="attendance-count absent-count">
                  <strong>{absentCount}</strong>
                  <span>欠席</span>
                </div>

                <div className="attendance-count undecided-count">
                  <strong>{undecidedCount}</strong>
                  <span>未定</span>
                </div>
              </div>

              <div className="attendance-table-wrapper">
                <table className="attendance-table">
                  <thead>
                    <tr>
                      <th>名前</th>
                      <th>出欠</th>
                      <th>コメント</th>
                    </tr>
                  </thead>

                  <tbody>
                    {selectedScheduleRecords.map(
                      (record) => (
                        <tr
  key={record.memberId}
  className={
    record.memberId ===
      currentAuthUserId
      ? "current-member-row"
      : ""
  }
>
  <td>
    <strong
      className={`gender-name gender-${record.gender}`}
    >
      {record.name}
    </strong>

    {record.memberId ===
      currentAuthUserId && (
        <span className="my-label">
          自分
        </span>
      )}
  </td>

                          <td>
                            <span
                              className={`attendance-table-status answer-${record.status}`}
                            >
                              {record.status}
                            </span>
                          </td>

                          <td>
                            {record.comment || (
                              <span className="no-comment">
                                －
                              </span>
                            )}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </section>
                    </section>
        ) : selectedMember ? (
          <section className="member-detail-page">
            <section className="profile-display-card">
              <div className="profile-display-header">
                <div className="profile-display-icon">
                  {selectedMember.avatarUrl ? (
                    <img
                      src={selectedMember.avatarUrl}
                      alt={`${selectedMember.name}のプロフィール画像`}
                    />
                  ) : (
                    selectedMember.name.charAt(0)
                  )}
                </div>

                <div>
                  <h3
                    className={`gender-name gender-${selectedMember.gender}`}
                  >
                    {selectedMember.name}
                  </h3>

                  <p>
                    {selectedMember.university ||
                      "大学未設定"}
                  </p>
                </div>
              </div>

              <div className="profile-display-list">
                <div className="profile-display-row">
                  <span>性別</span>

                  <strong>
                    {selectedMember.gender === "male"
                      ? "男性"
                      : selectedMember.gender === "female"
                        ? "女性"
                        : "未設定"}
                  </strong>
                </div>

                <div className="profile-display-row">
                  <span>誕生日</span>

                  <strong>
                    {selectedMember.birthday
                      ? `${formatScheduleDate(
                          selectedMember.birthday,
                        )}（${calculateAge(
                          selectedMember.birthday,
                        )}歳）`
                      : "未設定"}
                  </strong>
                </div>

                <div className="profile-display-row">
                  <span>何期生</span>

                  <strong>
                    {selectedMember.generation
                      ? `${selectedMember.generation}期生`
                      : "未設定"}
                  </strong>
                </div>

                <div className="profile-display-row">
                  <span>大学</span>

                  <strong>
                    {selectedMember.university ||
                      "未設定"}
                  </strong>
                </div>

                <div className="profile-display-row">
                  <span>学部・学科</span>

                  <strong>
                    {selectedMember.facultyDepartment ||
                      "未設定"}
                  </strong>
                </div>

                <div className="profile-display-row">
                  <span>学年</span>

                  <strong>
                    {selectedMember.grade ||
                      "未設定"}
                  </strong>
                </div>

                <div className="profile-display-row">
                  <span>住所</span>

                  <strong>
                    {selectedMember.address ||
                      "未設定"}
                  </strong>
                </div>

                <div className="profile-display-row profile-display-introduction">
                  <span>自己紹介</span>

                  <strong>
                    {selectedMember.introduction ||
                      "未設定"}
                  </strong>
                </div>
              </div>
            </section>
          </section>
        ) : (
          <>
            {selectedMenu === "予定" && (
  <section>
    <div className="schedule-list-heading">
      <h2>今後の予定</h2>

      <span className="schedule-list-count">
        {filteredVisibleSchedules.length}件
      </span>
    </div>

    <div
      className="schedule-filter"
      role="group"
      aria-label="予定の絞り込み"
    >
      {scheduleFilterOptions.map(
        (filterOption) => (
          <button
            type="button"
            key={filterOption.label}
            className={`schedule-filter-button ${
              scheduleFilter ===
              filterOption.label
                ? "active"
                : ""
            }`}
            aria-pressed={
              scheduleFilter ===
              filterOption.label
            }
            onClick={() =>
              setScheduleFilter(
                filterOption.label,
              )
            }
          >
            <span className="schedule-filter-label">
              {filterOption.label}
            </span>

            <span className="schedule-filter-count">
              {filterOption.count}
            </span>
          </button>
        ),
      )}
    </div>

    {filteredVisibleSchedules.length > 0 ? (
      filteredVisibleSchedules.map(
        (schedule) => (
          <button
            type="button"
            className="schedule-card schedule-card-button"
            key={schedule.id}
            onClick={() =>
              openScheduleDetail(schedule)
            }
          >
            <div className="schedule-card-header">
              <div>
                <p className="date">
                  {formatScheduleDate(
                    schedule.date,
                  )}
                </p>

                <h3>{schedule.title}</h3>
              </div>

              <span
                className={`answer-badge answer-${getMyStatus(
                  schedule.id,
                )}`}
              >
                {getMyStatus(schedule.id)}
              </span>
            </div>

            <p>
              🕒 {schedule.startTime}〜
              {schedule.endTime}
            </p>

            <p>
              📍 {schedule.location}
            </p>

            <p className="deadline">
              回答期限：
              {formatDateTime(
                schedule.responseDeadline,
              )}
            </p>
          </button>
        ),
      )
    ) : (
      <div className="schedule-filter-empty">
        <span aria-hidden="true">
          📭
        </span>

        <h3>
          {scheduleFilter === "出席予定"
            ? "出席予定はありません"
            : scheduleFilter === "未回答"
              ? "未回答の予定はありません"
              : "今後の予定はありません"}
        </h3>

        <p>
          {scheduleFilter === "出席予定"
            ? "出席と回答した予定がここに表示されます。"
            : scheduleFilter === "未回答"
              ? "現在、未回答の予定はありません。"
              : "新しい予定が公開されるとここに表示されます。"}
        </p>
      </div>
    )}
  </section>
)}

            {selectedMenu === "カレンダー" && (
              <section>
                <div className="calendar-header">
                  <button
                    type="button"
                    className="calendar-nav-button"
                    onClick={() => moveMonth(-1)}
                    aria-label="前の月"
                  >
                    ‹
                  </button>

                  <h2 className="calendar-month-title">
                    {monthTitle}
                  </h2>

                  <button
                    type="button"
                    className="calendar-nav-button"
                    onClick={() => moveMonth(1)}
                    aria-label="次の月"
                  >
                    ›
                  </button>
                </div>

                <div className="calendar-card">
                  <div className="weekday-grid">
                    {[
                      "日",
                      "月",
                      "火",
                      "水",
                      "木",
                      "金",
                      "土",
                    ].map((weekday) => (
                      <div
                        className="weekday"
                        key={weekday}
                      >
                        {weekday}
                      </div>
                    ))}
                  </div>

                  <div className="calendar-grid">
                    {calendarDays.map(
                      (day, index) => {
                        if (day === null) {
                          return (
                            <div
                              className="calendar-cell empty"
                              key={`empty-${index}`}
                            />
                          );
                        }

                        const dateString =
                          createDateString(
                            calendarMonth.getFullYear(),
                            calendarMonth.getMonth(),
                            day,
                          );

                        const daySchedules =
                          publishedSchedules.filter(
                            (schedule) =>
                              schedule.date ===
                              dateString,
                          );

                        const isSelected =
                          selectedDate === dateString;

                        return (
                          <button
                            type="button"
                            className={`calendar-cell ${isSelected
                                ? "selected"
                                : ""
                              }`}
                            key={dateString}
                            onClick={() =>
                              setSelectedDate(
                                dateString,
                              )
                            }
                          >
                            <span className="calendar-day-number">
                              {day}
                            </span>

                            {daySchedules.length >
                              0 && (
                                <span className="calendar-dot" />
                              )}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                <div className="selected-schedule-header">
                  <div>
                    <p className="selected-schedule-label">
                      選択した日
                    </p>

                    <h3>
                      {formatScheduleDate(
                        selectedDate,
                      )}
                    </h3>
                  </div>

                  <span className="selected-schedule-count">
                    {selectedSchedules.length}件
                  </span>
                </div>

                {selectedSchedules.length > 0 ? (
                  <div className="calendar-event-list">
                    {selectedSchedules.map(
                      (schedule) => (
                        <button
                          type="button"
                          className="calendar-event-card calendar-event-button"
                          key={schedule.id}
                          onClick={() =>
                            openScheduleDetail(
                              schedule,
                            )
                          }
                        >
                          <div className="calendar-event-time">
                            <strong>
                              {schedule.startTime}
                            </strong>
                            <span>
                              {schedule.endTime}
                            </span>
                          </div>

                          <div className="calendar-event-line" />

                          <div className="calendar-event-information">
                            <h3>
                              {schedule.title}
                            </h3>
                            <p>
                              📍 {schedule.location}
                            </p>

                            <span className="calendar-answer">
                              回答：
                              {getMyStatus(
                                schedule.id,
                              )}
                            </span>
                          </div>

                          <span className="calendar-event-arrow">
                            ›
                          </span>
                        </button>
                      ),
                    )}
                  </div>
                ) : (
                  <div className="calendar-empty-message">
                    <span>📭</span>
                    <h3>予定はありません</h3>
                    <p>
                      この日には予定が登録されていません。
                    </p>
                  </div>
                )}
              </section>
            )}

            {selectedMenu === "メンバー" && (
  <section>
    <div className="member-list-heading">
      <h2>メンバー一覧</h2>

      <div
        className="member-list-switch"
        role="group"
        aria-label="メンバー一覧の表示切り替え"
      >
        <button
          type="button"
          className={`member-list-switch-button ${
            memberListMode === "all"
              ? "active"
              : ""
          }`}
          onClick={() => {
            setMemberListMode("all");
            setGenerationInput("");
            setSelectedGeneration("");
          }}
        >
          メンバー一覧
        </button>

        <button
          type="button"
          className={`member-list-switch-button ${
            memberListMode === "generation"
              ? "active"
              : ""
          }`}
          onClick={() =>
            setMemberListMode("generation")
          }
        >
          期別メンバー一覧
        </button>
      </div>
    </div>

    {memberListMode === "generation" && (
      <form
        className="generation-member-search"
        onSubmit={(event) => {
          event.preventDefault();

          if (
            !generationInput ||
            Number(generationInput) < 1
          ) {
            return;
          }

          setSelectedGeneration(
            String(Number(generationInput)),
          );
        }}
      >
        <div className="generation-member-input-wrapper">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            value={generationInput}
            placeholder="例：14"
            aria-label="表示する期"
            onChange={(event) => {
              const numericValue =
                event.target.value
                  .replace(/\D/g, "")
                  .slice(0, 3);

              setGenerationInput(
                numericValue,
              );

              setSelectedGeneration("");
            }}
          />

          <span>期</span>
        </div>

        <button
          type="submit"
          disabled={
            !generationInput ||
            Number(generationInput) < 1
          }
        >
          表示
        </button>
      </form>
    )}

    {memberListMode === "generation" &&
      selectedGeneration && (
        <div className="generation-member-result-heading">
          <strong>
            {selectedGeneration}期生
          </strong>

          <span>
            {displayedMembers.length}人
          </span>
        </div>
      )}

    {memberListMode === "generation" &&
    !selectedGeneration ? (
      <div className="member-list-empty">
        <p>
          見たい期を入力してください。
        </p>
      </div>
    ) : displayedMembers.length > 0 ? (
      displayedMembers.map((member) => (
        <button
          type="button"
          className="member-card"
          key={member.userId}
          onClick={() =>
          openMemberDetail(member)
    }
    >
      <div className="member-icon">
        {member.avatarUrl ? (
          <img
            src={member.avatarUrl}
            alt=""
          />
        ) : (
          member.name.charAt(0)
        )}
      </div>

      <div className="member-information">
        <h3
          className={`gender-name gender-${member.gender}`}
        >
          {member.name}
        </h3>

        <p>
          {member.generation
            ? `${member.generation}期生`
            : "何期生か未設定"}
        </p>

        <p>
          {member.university ||
            "大学未設定"}
        </p>

        <p>
          {member.grade ||
            "学年未設定"}
        </p>

        <p>
          {calculateAge(member.birthday) !==
          null
            ? `${calculateAge(
                member.birthday,
              )}歳`
            : "年齢未設定"}
        </p>
      </div>

      <span
        className="member-card-arrow"
        aria-hidden="true"
      >
        ›
      </span>
    </button>
  ))
    ) : (
      <div className="member-list-empty">
        <p>
          {selectedGeneration}期生に
          該当するメンバーはいません。
        </p>
      </div>
    )}
  </section>
)}

                        {selectedMenu === "マイページ" && (
              <section>
                <h2>
                  {isProfileEditing
                    ? "プロフィール編集"
                    : "プロフィール"}
                </h2>

                {!isProfileEditing && (
                  <>
                    <section className="profile-display-card">
                      <div className="profile-display-header">
                        <div className="profile-display-icon">
                          {loggedInUser?.avatarUrl ? (
                            <img
                              src={loggedInUser.avatarUrl}
                              alt="プロフィール画像"
                            />
                          ) : (
                            loggedInUser?.name.charAt(0)
                          )}
                        </div>

                        <div>
                          <h3
                            className={`gender-name gender-${loggedInUser?.gender ?? "male"}`}
                          >
                            {loggedInUser?.name ??
                              "未設定"}
                          </h3>

                          <p>
                            {loggedInUser?.university ||
                              "大学未設定"}
                          </p>
                        </div>
                      </div>

                      <div className="profile-display-list">
                        <div className="profile-display-row">
                          <span>性別</span>

                          <strong>
                            {loggedInUser?.gender === "male"
                              ? "男性"
                              : loggedInUser?.gender === "female"
                                ? "女性"
                                : "未設定"}
                          </strong>
                        </div>

                        <div className="profile-display-row">
                          <span>誕生日</span>

                          <strong>
                            {loggedInUser?.birthday
                              ? `${formatScheduleDate(
                                  loggedInUser.birthday,
                                )}（${calculateAge(
                                  loggedInUser.birthday,
                                )}歳）`
                              : "未設定"}
                          </strong>
                        </div>

                        <div className="profile-display-row">
                          <span>学部・学科</span>

                          <strong>
                            {loggedInUser?.facultyDepartment ||
                              "未設定"}
                          </strong>
                        </div>

                        <div className="profile-display-row">
                          <span>学年</span>

                          <strong>
                            {loggedInUser?.grade ||
                              "未設定"}
                          </strong>
                        </div>

                        <div className="profile-display-row">
                          <span>何期生</span>

                          <strong>
                            {loggedInUser?.generation
                              ? `${loggedInUser.generation}期生`
                              : "未設定"}
                          </strong>
                        </div>

                        <div className="profile-display-row">
                          <span>住所</span>

                          <strong>
                            {loggedInUser?.address ||
                              "未設定"}
                          </strong>
                        </div>

                        <div className="profile-display-row profile-display-introduction">
                          <span>自己紹介</span>

                          <strong>
                            {loggedInUser?.introduction ||
                              "未設定"}
                          </strong>
                        </div>
                      </div>
                    </section>

                    <button
                      type="button"
                      className="profile-edit-button"
                      onClick={openProfileEdit}
                    >
                      プロフィールを編集する
                    </button>
                  </>
                )}

                {!isProfileEditing &&
                  isAdmin && (
                  <section className="admin-menu">
                    <div>
                      <p className="admin-menu-label">
                        ADMIN MENU
                      </p>
                      <h2>管理者メニュー</h2>
                    </div>

                    <button
                      type="button"
                      className="admin-schedule-button"
                      onClick={() => {
                        setIsScheduleFormDirty(false);
                        setEditingSchedule(null);
                        setSelectedSchedule(null);
                        setIsScheduleFormOpen(true);

                        window.scrollTo({
                          top: 0,
                          behavior: "smooth",
                        });
                      }}
                    >
                      新しい予定を登録する
                    </button>
                  </section>
                )}

                  {!isProfileEditing &&
                  isAdmin &&
                  activeGroup && (
  <section className="admin-role-card">
    <div className="admin-role-heading">
      <div>
        <p className="admin-menu-label">
          ADMIN ROLE
        </p>

        <h2>管理者権限</h2>
      </div>

      <span>
        現在{adminCount}人
      </span>
    </div>

    <div className="current-admin-list">
      <h3>現在の管理者</h3>

      {adminMembers
        .filter(
          (member) =>
            member.role === "admin",
        )
        .map((member) => (
          <div
            className="current-admin-row"
            key={member.userId}
          >
            <span
              className={`gender-name gender-${member.gender}`}
            >
              {member.name}
            </span>

            {member.userId ===
              currentAuthUserId && (
                <small>自分</small>
              )}
          </div>
        ))}
    </div>

    {adminCandidates.length > 0 ? (
      <>
        <label className="admin-member-select">
          <span>
            管理者にするメンバー
          </span>

          <select
            value={selectedAdminUserId}
            onChange={(event) => {
              setSelectedAdminUserId(
                event.target.value,
              );
              setAdminActionError("");
            }}
          >
            <option value="">
              選択してください
            </option>

            {adminCandidates.map(
              (member) => (
                <option
                  key={member.userId}
                  value={member.userId}
                >
                  {member.name}
                </option>
              ),
            )}
          </select>
        </label>

        <button
          type="button"
          className="grant-admin-button"
          disabled={
            isAdminActionLoading ||
            !selectedAdminUserId
          }
          onClick={grantAdminRole}
        >
          {isAdminActionLoading
            ? "処理中..."
            : "管理者権限を与える"}
        </button>
      </>
    ) : (
      <p className="admin-role-note">
        管理者に変更できる一般メンバーはいません。
      </p>
    )}

    {adminActionError && (
      <p className="admin-action-error">
        {adminActionError}
      </p>
    )}

    <button
      type="button"
      className="relinquish-admin-button"
      disabled={isAdminActionLoading}
      onClick={() =>
        setIsRelinquishConfirmOpen(true)
      }
    >
      管理者権限を手放す
    </button>
  </section>
)}

                  {isProfileEditing && (
  <div className="profile-form">
    <div className="profile-avatar-picker">
      <label className="profile-avatar-button">
        <div className="profile-avatar-preview">
          {profileDraft.avatarUrl ? (
            <img
              src={profileDraft.avatarUrl}
              alt="プロフィール画像"
            />
          ) : (
            <span>
              {profileDraft.name
                .trim()
                .charAt(0) || "?"}
            </span>
          )}

          <div className="profile-avatar-camera">
            📷
          </div>
        </div>

        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file =
              event.target.files?.[0];

            if (!file) {
              return;
            }

            if (
              !file.type.startsWith(
                "image/",
              )
            ) {
              alert(
                "画像ファイルを選択してください。",
              );

              event.target.value = "";
              return;
            }

            if (
              file.size >
              5 * 1024 * 1024
            ) {
              alert(
                "プロフィール画像は5MB以下にしてください。",
              );

              event.target.value = "";
              return;
            }

            setProfileAvatarFile(
              file,
            );

            const reader =
              new FileReader();

            reader.onload = () => {
              setProfileDraft(
                (current) => ({
                  ...current,
                  avatarUrl:
                    typeof reader.result ===
                    "string"
                      ? reader.result
                      : current.avatarUrl,
                }),
              );
            };

            reader.readAsDataURL(
              file,
            );
          }}
        />
      </label>

      <strong>
        プロフィール画像
      </strong>

      <small>
        任意・タップして変更
      </small>
    </div>

    <label>
      名前

                    <input
                      type="text"
                      value={profileDraft.name}
                      onChange={(event) =>
                        setProfileDraft((current) => ({
                          ...current,
                          name: event.target.value,
                        }))
                      }
                    />
                  </label>

                  <label>
                    性別

                    <select
                      value={profileDraft.gender}
                      onChange={(event) =>
                        setProfileDraft((current) => ({
                          ...current,
                          gender:
                            event.target.value as
                            | Gender
                            | "",
                        }))
                      }
                    >
                      <option value="">
                        選択してください
                      </option>

                      <option value="male">
                        男性
                      </option>

                      <option value="female">
                        女性
                      </option>
                    </select>
                  </label>

                  <label>
                    誕生日

                    <input
                      type="date"
                      value={profileDraft.birthday}
                      max={new Date()
                        .toISOString()
                        .split("T")[0]}
                      onChange={(event) =>
                        setProfileDraft((current) => ({
                          ...current,
                          birthday:
                            event.target.value,
                        }))
                      }
                    />

                    {profileDraft.birthday &&
                      calculateAge(
                        profileDraft.birthday,
                      ) !== null && (
                        <small className="profile-age">
                          現在
                          {calculateAge(
                            profileDraft.birthday,
                          )}
                          歳
                        </small>
                      )}
                  </label>

                  <label>
                    大学

                    <input
                      type="text"
                      value={profileDraft.university}
                      placeholder="例：神戸大学"
                      onChange={(event) =>
                        setProfileDraft((current) => ({
                          ...current,
                          university:
                            event.target.value,
                        }))
                      }
                    />
                  </label>

                  <label>
                    学部・学科

                    <input
                      type="text"
                      value={
                        profileDraft.facultyDepartment
                      }
                      placeholder="例：工学部"
                      onChange={(event) =>
                        setProfileDraft((current) => ({
                          ...current,
                          facultyDepartment:
                            event.target.value,
                        }))
                      }
                    />
                  </label>

                  <label>
                    学年

                    <select
                      value={profileDraft.grade}
                      onChange={(event) =>
                        setProfileDraft((current) => ({
                          ...current,
                          grade: event.target.value,
                        }))
                      }
                    >
                      <option value="">
                        選択してください
                      </option>

                      <option value="1年生">
                        1年生
                      </option>

                      <option value="2年生">
                        2年生
                      </option>

                      <option value="3年生">
                        3年生
                      </option>

                      <option value="4年生">
                        4年生
                      </option>

                      <option value="大学院生">
                        大学院生
                      </option>

                      <option value="社会人">
                        社会人
                      </option>

                      <option value="その他">
                        その他
                      </option>
                                        </select>
                  </label>

                  <label>
                    何期生

                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={3}
                      value={
                        profileDraft.generation
                      }
                      placeholder="例：14"
                      onChange={(event) => {
                        const numericValue =
                          event.target.value
                            .replace(
                              /\D/g,
                              "",
                            )
                            .slice(0, 3);

                        setProfileDraft(
                          (current) => ({
                            ...current,
                            generation:
                              numericValue,
                          }),
                        );
                      }}
                    />
                  </label>

                  <label>
                    住所

                    <input
                      type="text"
                      value={
                        profileDraft.address
                      }
                      placeholder="例：兵庫県神戸市"
                      onChange={(event) =>
                        setProfileDraft(
                          (current) => ({
                            ...current,
                            address:
                              event.target.value,
                          }),
                        )
                      }
                    />
                  </label>

                  <label>
                    自己紹介

                    <textarea
                      value={profileDraft.introduction}
                      maxLength={150}
                      placeholder="自己紹介を入力してください"
                      onChange={(event) =>
                        setProfileDraft((current) => ({
                          ...current,
                          introduction:
                            event.target.value,
                        }))
                      }
                    />
                  </label>

                                    <button
                    type="button"
                    onClick={saveProfile}
                  >
                    保存する
                  </button>
                </div>
              )}

              {!isProfileEditing && (
                <>
                  <section className="account-summary-card">
                    <h2>所属グループ</h2>

                    <div className="account-summary-row">
                      <span>現在のグループ</span>

                      <strong>
                        {activeGroup?.name ?? "未設定"}
                      </strong>
                    </div>

                    <div className="account-summary-row">
                      <span>登録メール</span>

                      <strong>
                        {loggedInUser?.email ?? "未設定"}
                      </strong>
                    </div>

                    {activeMembership?.role === "admin" &&
                      activeGroup && (
                        <div className="account-summary-row">
                          <span>招待コード</span>

                          <strong>
                            {activeGroup.inviteCode}
                          </strong>
                        </div>
                      )}
                  </section>

                  <section className="settings-card">
                    <h2>設定</h2>

                    <div className="settings-button-list">
                      <button
                        type="button"
                        className="settings-action-button"
                        onClick={() =>
                          openGroupOnboarding("admin")
                        }
                      >
                        <span>
                          新しいグループを作る
                        </span>

                        <span>›</span>
                      </button>

                      <button
                        type="button"
                        className="settings-action-button"
                        onClick={() =>
                          openGroupOnboarding("member")
                        }
                      >
                        <span>
                          ほかのグループに参加する
                        </span>

                        <span>›</span>
                      </button>

                      <button
                        type="button"
                        className="settings-action-button logout"
                        onClick={() =>
                          setIsLogoutConfirmOpen(true)
                        }
                      >
                        <span>ログアウト</span>

                        <span>›</span>
                      </button>
                    </div>
                  </section>
                </>
              )}

              </section>
            )}
          </>
        )}
      </main>

      {isDiscardConfirmOpen && (
        <div
          className="change-warning-overlay"
          role="presentation"
          onClick={cancelDiscardChanges}
        >
          <div
            className="change-warning-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-warning-title"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="change-warning-icon">
              !
            </div>

            <h2 id="change-warning-title">
              内容が変更されています
            </h2>

            <p>
              保存していない変更があります。
              <br />
              このまま移動してもよろしいですか？
            </p>

            <div className="change-warning-buttons">
              <button
                type="button"
                className="change-warning-cancel-button"
                onClick={
                  cancelDiscardChanges
                }
              >
                キャンセル
              </button>

              <button
                type="button"
                className="change-warning-confirm-button"
                onClick={
                  confirmDiscardChanges
                }
              >
                移動する
              </button>
            </div>
          </div>
        </div>
      )}


      {isRelinquishConfirmOpen && (
  <div
    className="logout-modal-overlay"
    role="presentation"
    onClick={() =>
      setIsRelinquishConfirmOpen(false)
    }
  >
    <div
      className="logout-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="relinquish-modal-title"
      onClick={(event) =>
        event.stopPropagation()
      }
    >
      <div className="delete-modal-icon">
        ⚠️
      </div>

      <h2 id="relinquish-modal-title">
        管理者権限を手放しますか？
      </h2>

      <p>
        {adminCount <= 1 ? (
          <>
            管理者権限を手放すと
            このグループは削除されますが、
            よろしいですか？
          </>
        ) : (
          <>
            管理者権限を手放すと
            一般メンバーになります。
            <br />
            グループは削除されません。
          </>
        )}
      </p>

      <div className="logout-modal-buttons">
        <button
          type="button"
          className="logout-cancel-button"
          disabled={isAdminActionLoading}
          onClick={() =>
            setIsRelinquishConfirmOpen(false)
          }
        >
          キャンセル
        </button>

        <button
          type="button"
          className="delete-confirm-button"
          disabled={isAdminActionLoading}
          onClick={relinquishAdminRole}
        >
          {isAdminActionLoading
            ? "処理中..."
            : "権限を手放す"}
        </button>
      </div>
    </div>
  </div>
)}

      {isLogoutConfirmOpen && (
        <div
          className="logout-modal-overlay"
          role="presentation"
          onClick={() =>
            setIsLogoutConfirmOpen(false)
          }
        >
          <div
            className="logout-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="logout-modal-title"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="logout-modal-icon">
              ↪
            </div>

            <h2 id="logout-modal-title">
              ログアウトしますか？
            </h2>

            <p>
              ログアウトすると、次回アプリを開いたときに
              ログイン画面が表示されます。
            </p>

            <div className="logout-modal-buttons">
              <button
                type="button"
                className="logout-cancel-button"
                onClick={() =>
                  setIsLogoutConfirmOpen(false)
                }
              >
                キャンセル
              </button>

              <button
                type="button"
                className="logout-confirm-button"
                onClick={logout}
              >
                ログアウト
              </button>
            </div>
          </div>
        </div>
      )}

      {successMessage && (
        <div
          className="success-modal-overlay"
          role="presentation"
        >
          <div
            className="success-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="success-modal-title"
          >
            <div className="success-modal-icon">
              ✓
            </div>

            <h2 id="success-modal-title">
              {successMessage}
            </h2>

            <button
              type="button"
              className="success-modal-ok-button"
              onClick={() =>
                setSuccessMessage("")
              }
            >
              OK
            </button>
          </div>
        </div>
      )}

      {isDeleteConfirmOpen &&
        editingSchedule && (
          <div
            className="logout-modal-overlay"
            role="presentation"
            onClick={() =>
              setIsDeleteConfirmOpen(false)
            }
          >
            <div
              className="logout-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-modal-title"
              onClick={(event) =>
                event.stopPropagation()
              }
            >
              <div className="delete-modal-icon">
                🗑️
              </div>

              <h2 id="delete-modal-title">
                本当に削除しますか？
              </h2>

              <p>
                「{editingSchedule.title}」を
                削除します。
                <br />
                削除した予定と出欠回答は
                元に戻せません。
              </p>

              <div className="logout-modal-buttons">
                <button
                  type="button"
                  className="logout-cancel-button"
                  onClick={() =>
                    setIsDeleteConfirmOpen(
                      false,
                    )
                  }
                >
                  いいえ
                </button>

                <button
                  type="button"
                  className="delete-confirm-button"
                  onClick={deleteSchedule}
                >
                  はい
                </button>
              </div>
            </div>
          </div>
        )}

      <nav className="bottom-menu">
        {(
          [
            "予定",
            "カレンダー",
            "メンバー",
            "マイページ",
          ] as MenuName[]
        ).map((menu) => (
          <button
            key={menu}
            type="button"
            className={
              selectedMenu === menu
                ? "active"
                : ""
            }
            onClick={() => changeMenu(menu)}
          >
            <span className="menu-icon">
              {menu === "予定" && "🗒️"}
              {menu === "カレンダー" && "📅"}
              {menu === "メンバー" && "👥"}
              {menu === "マイページ" && "👤"}
            </span>

            <span>{menu}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export default App;
