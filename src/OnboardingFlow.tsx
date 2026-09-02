import {
  type ChangeEvent,
  useState,
} from "react";
import { supabase } from "./lib/supabase";
import "./OnboardingFlow.css";

export type GroupRole = "admin" | "member";

export type Gender = "male" | "female";

export type CircleGroup = {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  createdAt: string;
};

export type GroupMembership = {
  groupId: string;
  role: GroupRole;
};

export type AppUser = {
  name: string;
  email: string;
  gender: Gender;
  birthday: string;
  university: string;
  facultyDepartment: string;
  grade: string;
  generation: string;
  address: string;
  introduction: string;
  avatarUrl: string;
  groups: GroupMembership[];
  activeGroupId: string;
};

type OnboardingMode = "first-login" | "group-only";
type JoinMethod = "invite" | "search";
type AuthMode = "login" | "signup";

type GroupSearchRow = {
  id: string;
  name: string;
  description: string;
  created_at: string;
};

type GroupDatabaseRow = GroupSearchRow & {
  invite_code?: string | null;
};

type MembershipDatabaseRow = {
  group_id: string;
  role: GroupRole;
};

type OnboardingFlowProps = {
  initialUser: AppUser | null;
  mode?: OnboardingMode;
  initialRole?: GroupRole;
  onComplete: (user: AppUser) => void;
  onCancel?: () => void;
};

type GroupSelection =
  | {
      kind: "create";
      groupName: string;
      groupDescription: string;
    }
  | {
      kind: "join-by-invite";
      inviteCode: string;
      selectedGroup: CircleGroup;
    }
  | {
      kind: "join-by-search";
      selectedGroup: CircleGroup;
    };

const USER_STORAGE_KEY = "circle-square-user";
const GROUP_STORAGE_KEY = "circle-square-groups";
const LOGIN_STORAGE_KEY = "circle-square-logged-in";

function readLocalStorage<T>(
  key: string,
  fallback: T,
): T {
  const storedValue = localStorage.getItem(key);

  if (!storedValue) {
    return fallback;
  }

  try {
    return JSON.parse(storedValue) as T;
  } catch {
    return fallback;
  }
}

export function loadStoredUser(): AppUser | null {
  if (typeof window === "undefined") {
    return null;
  }

  return readLocalStorage<AppUser | null>(
    USER_STORAGE_KEY,
    null,
  );
}

export function loadStoredGroups(): CircleGroup[] {
  if (typeof window === "undefined") {
    return [];
  }

  return readLocalStorage<CircleGroup[]>(
    GROUP_STORAGE_KEY,
    [],
  );
}

export function isStoredLoggedIn() {
  if (typeof window === "undefined") {
    return false;
  }

  return (
    localStorage.getItem(LOGIN_STORAGE_KEY) === "true"
  );
}

export function saveStoredUser(user: AppUser) {
  localStorage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify(user),
  );
}

export function saveStoredGroups(
  groups: CircleGroup[],
) {
  localStorage.setItem(
    GROUP_STORAGE_KEY,
    JSON.stringify(groups),
  );
}

export function setStoredLoginState(
  isLoggedIn: boolean,
) {
  localStorage.setItem(
    LOGIN_STORAGE_KEY,
    String(isLoggedIn),
  );
}

function toCircleGroup(
  row: GroupDatabaseRow,
): CircleGroup {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    inviteCode: row.invite_code ?? "",
    createdAt: row.created_at,
  };
}

function OnboardingFlow({
  initialUser,
  mode = "first-login",
  initialRole,
  onComplete,
  onCancel,
}: OnboardingFlowProps) {
  const isGroupOnly = mode === "group-only";

  const emptyUser: AppUser = {
  name: "",
  email: "",
  gender: "" as Gender,
  birthday: "",
  university: "",
  facultyDepartment: "",
  grade: "",
  generation: "",
  address: "",
  introduction: "",
  avatarUrl: "",
  groups: [],
  activeGroupId: "",
};

  const baseUser = initialUser ?? emptyUser;

  const [showWelcome, setShowWelcome] = useState(
    !isGroupOnly,
  );

  const [step, setStep] = useState<1 | 2 | 3>(
    isGroupOnly ? 2 : 1,
  );

  const [name, setName] = useState(baseUser.name);
  const [email, setEmail] = useState(baseUser.email);

  const [authMode, setAuthMode] =
  useState<AuthMode>("login");

const [password, setPassword] =
  useState("");

const [authError, setAuthError] =
  useState("");

const [isSubmitting, setIsSubmitting] =
  useState(false);

  const [role, setRole] = useState<
    GroupRole | ""
  >(initialRole ?? "");

  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] =
    useState("");

  const [joinMethod, setJoinMethod] =
    useState<JoinMethod>("invite");

  const [inviteCode, setInviteCode] = useState("");
  const [searchWord, setSearchWord] = useState("");
  const [selectedGroupId, setSelectedGroupId] =
    useState("");

  const [gender, setGender] = useState<
    Gender | ""
  >(
    baseUser.gender ?? "",
  );

  const [birthday, setBirthday] = useState(
    baseUser.birthday ?? "",
  );

  const [university, setUniversity] = useState(
    baseUser.university ?? "",
  );

  const [
    facultyDepartment,
    setFacultyDepartment,
  ] = useState(
    baseUser.facultyDepartment ?? "",
  );

    const [grade, setGrade] = useState(
    baseUser.grade ?? "",
  );

  const [generation, setGeneration] = useState(
    baseUser.generation ?? "",
  );

  const [address, setAddress] = useState(
    baseUser.address ?? "",
  );

  const [introduction, setIntroduction] =
    useState(baseUser.introduction ?? "");

  const [avatarFile, setAvatarFile] =
    useState<File | null>(null);

  const [avatarPreview, setAvatarPreview] =
    useState(baseUser.avatarUrl ?? "");

  const [searchResults, setSearchResults] =
    useState<CircleGroup[]>([]);

  const [isSearching, setIsSearching] =
    useState(false);

  const [errors, setErrors] = useState<
    Record<string, string>
  >({});

  const [searchMessage, setSearchMessage] =
    useState("");

    const [
    pendingGroupSelection,
    setPendingGroupSelection,
  ] = useState<GroupSelection | null>(null);

  const clearError = (errorName: string) => {
    setErrors((currentErrors) => {
      const nextErrors = { ...currentErrors };
      delete nextErrors[errorName];
      return nextErrors;
    });
  };

  const handleAvatarChange = (
  event: ChangeEvent<HTMLInputElement>,
) => {
  const file =
    event.target.files?.[0];

  if (!file) {
    return;
  }

  if (!file.type.startsWith("image/")) {
    alert(
      "画像ファイルを選択してください。",
    );
    event.target.value = "";
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    alert(
      "プロフィール画像は5MB以下にしてください。",
    );
    event.target.value = "";
    return;
  }

  setAvatarFile(file);

  const reader = new FileReader();

  reader.onload = () => {
    setAvatarPreview(
      typeof reader.result === "string"
        ? reader.result
        : "",
    );
  };

  reader.readAsDataURL(file);
};

const uploadAvatar = async (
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

    setAuthError(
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

  const validateAccountInformation = async () => {
  const nextErrors: Record<string, string> = {};

  if (
    authMode === "signup" &&
    !name.trim()
  ) {
    nextErrors.name =
      "名前を入力してください。";
  }

  if (!email.trim()) {
    nextErrors.email =
      "メールアドレスを入力してください。";
  } else if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      email.trim(),
    )
  ) {
    nextErrors.email =
      "正しいメールアドレスを入力してください。";
  }

  if (!password) {
    nextErrors.password =
      "パスワードを入力してください。";
  } else if (password.length < 6) {
    nextErrors.password =
      "パスワードは6文字以上にしてください。";
  }

  setErrors(nextErrors);
  setAuthError("");

  if (Object.keys(nextErrors).length > 0) {
    return;
  }

  if (authMode === "signup") {
    setStep(2);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });

    return;
  }

  setIsSubmitting(true);

  const {
    data: authData,
    error: signInError,
  } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (signInError || !authData.user) {
    setAuthError(
      "メールアドレスまたはパスワードが正しくありません。",
    );
    setIsSubmitting(false);
    return;
  }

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
    
    .eq("id", authData.user.id)
    .single();

  if (profileError || !profile) {
    await supabase.auth.signOut();

    setAuthError(
      "プロフィール情報が見つかりませんでした。",
    );
    setIsSubmitting(false);
    return;
  }

  const {
  data: membershipRows,
  error: membershipsError,
} = await supabase
  .from("group_members")
  .select("group_id, role")
  .eq("user_id", authData.user.id);

if (membershipsError) {
  console.error(membershipsError);

  await supabase.auth.signOut();

  setAuthError(
    "所属グループを読み込めませんでした。",
  );
  setIsSubmitting(false);
  return;
}

const memberships: GroupMembership[] =
  (membershipRows ?? []).map((row) => ({
    groupId: row.group_id,
    role: row.role as GroupRole,
  }));

const groupIds = memberships.map(
  (membership) => membership.groupId,
);

let supabaseGroups: CircleGroup[] = [];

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
    console.error(groupsError);

    await supabase.auth.signOut();

    setAuthError(
      "グループ情報を読み込めませんでした。",
    );
    setIsSubmitting(false);
    return;
  }

  supabaseGroups = (
    (groupRows ?? []) as GroupDatabaseRow[]
  ).map(toCircleGroup);
}

const loginEmail =
  authData.user.email ?? email.trim();

const storedUser = loadStoredUser();

const canReuseActiveGroup =
  storedUser?.email.toLowerCase() ===
    loginEmail.toLowerCase() &&
  memberships.some(
    (membership) =>
      membership.groupId ===
      storedUser.activeGroupId,
  );

 const activeGroupId = canReuseActiveGroup
  ? storedUser?.activeGroupId ?? ""
  : memberships[0]?.groupId ?? "";

const loggedInAppUser: AppUser = {
  name: profile.name,
  email: loginEmail,
  gender: profile.gender as Gender,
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
  groups: memberships,
  activeGroupId,
};

saveStoredGroups(
  supabaseGroups,
);

saveStoredUser(
  loggedInAppUser,
);

setStoredLoginState(true);
setIsSubmitting(false);

onComplete(
  loggedInAppUser,
);
};

 const searchGroups = async () => {
  const keyword = searchWord.trim();

  setSelectedGroupId("");
  setSearchResults([]);
  setSearchMessage("");
  clearError("selectedGroup");

  if (!keyword) {
    setSearchMessage(
      "検索するグループ名を入力してください。",
    );
    return;
  }

  if (keyword.length < 2) {
    setSearchMessage(
      "グループ名を2文字以上入力してください。",
    );
    return;
  }

  setIsSearching(true);

  const { data, error } = await supabase.rpc(
    "search_circle_groups",
    {
      search_text: keyword,
    },
  );

  setIsSearching(false);

  if (error) {
    console.error(error);

    setSearchMessage(
      "グループを検索できませんでした。",
    );
    return;
  }

  const rows = (data ?? []) as GroupSearchRow[];

  const foundGroups: CircleGroup[] = rows.map(
    (row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? "",
      inviteCode: "",
      createdAt: row.created_at,
    }),
  );

  setSearchResults(foundGroups);

  if (foundGroups.length === 0) {
    setSearchMessage(
      "そのグループは見つかりませんでした。",
    );
    return;
  }

  setSearchMessage(
    `${foundGroups.length}件のグループが見つかりました。`,
  );
};
  const getGroupSelection = async ():
    Promise<GroupSelection | null> => {
    const nextErrors: Record<string, string> = {};

    if (!role) {
      nextErrors.role =
        "管理者かメンバーかを選択してください。";

      setErrors(nextErrors);
      return null;
    }

    if (role === "admin") {
      const trimmedGroupName = groupName.trim();

      if (!trimmedGroupName) {
        nextErrors.groupName =
          "グループ名を入力してください。";
      }

      setErrors(nextErrors);

      if (Object.keys(nextErrors).length > 0) {
        return null;
      }

      return {
        kind: "create",
        groupName: trimmedGroupName,
        groupDescription:
          groupDescription.trim(),
      };
    }

    if (joinMethod === "invite") {
      const normalizedInviteCode = inviteCode
        .trim()
        .toUpperCase();

      if (!normalizedInviteCode) {
        nextErrors.inviteCode =
          "招待コードを入力してください。";

        setErrors(nextErrors);
        return null;
      }

      const { data, error } = await supabase.rpc(
        "find_circle_group_by_invite",
        {
          search_invite_code:
            normalizedInviteCode,
        },
      );

      if (error) {
        console.error(error);
        nextErrors.inviteCode =
          "招待コードを確認できませんでした。";

        setErrors(nextErrors);
        return null;
      }

      const rows =
        (data ?? []) as GroupSearchRow[];
      const row = rows[0];

      if (!row) {
        nextErrors.inviteCode =
          "招待コードに一致するグループがありません。";

        setErrors(nextErrors);
        return null;
      }

      setErrors({});

      return {
        kind: "join-by-invite",
        inviteCode: normalizedInviteCode,
        selectedGroup: toCircleGroup(row),
      };
    }

    if (!selectedGroupId) {
      nextErrors.selectedGroup =
        "参加するグループを選択してください。";

      setErrors(nextErrors);
      return null;
    }

    const selectedGroup = searchResults.find(
      (group) =>
        group.id === selectedGroupId,
    );

    if (!selectedGroup) {
      nextErrors.selectedGroup =
        "選択したグループが見つかりませんでした。";

      setErrors(nextErrors);
      return null;
    }

    setErrors({});

    return {
      kind: "join-by-search",
      selectedGroup,
    };
  };

  const executeGroupSelection = async (
    selection: GroupSelection,
    sourceUser: AppUser,
  ): Promise<AppUser | null> => {
    let selectedGroup: CircleGroup;
    let membershipRole: GroupRole;

    if (selection.kind === "create") {
      const { data, error } = await supabase.rpc(
        "create_circle_group",
        {
          group_name: selection.groupName,
          group_description:
            selection.groupDescription,
        },
      );

      if (error) {
        console.error(error);
        setAuthError(
          `グループを作成できませんでした：${error.message}`,
        );
        return null;
      }

      const row = (Array.isArray(data)
        ? data[0]
        : data) as GroupDatabaseRow | null;

      if (!row) {
        setAuthError(
          "作成したグループ情報を取得できませんでした。",
        );
        return null;
      }

      selectedGroup = toCircleGroup(row);
      membershipRole = "admin";
    } else if (
      selection.kind === "join-by-invite"
    ) {
      const { data, error } = await supabase.rpc(
        "join_circle_group",
        {
          group_invite_code:
            selection.inviteCode,
        },
      );

      if (error) {
        console.error(error);
        setAuthError(
          `グループに参加できませんでした：${error.message}`,
        );
        return null;
      }

      const membership = (Array.isArray(data)
        ? data[0]
        : data) as MembershipDatabaseRow | null;

      selectedGroup = selection.selectedGroup;
      membershipRole =
        membership?.role ?? "member";
    } else {
      const { data, error } = await supabase.rpc(
        "join_circle_group_by_id",
        {
          target_group_id:
            selection.selectedGroup.id,
        },
      );

      if (error) {
        console.error(error);
        setAuthError(
          `グループに参加できませんでした：${error.message}`,
        );
        return null;
      }

      const membership = (Array.isArray(data)
        ? data[0]
        : data) as MembershipDatabaseRow | null;

      selectedGroup = selection.selectedGroup;
      membershipRole =
        membership?.role ?? "member";
    }

    const isAlreadyMember = sourceUser.groups.some(
      (membership) =>
        membership.groupId === selectedGroup.id,
    );

    const nextUser: AppUser = {
      ...sourceUser,
      groups: isAlreadyMember
        ? sourceUser.groups
        : [
            ...sourceUser.groups,
            {
              groupId: selectedGroup.id,
              role: membershipRole,
            },
          ],
      activeGroupId: selectedGroup.id,
    };

    const storedGroups = loadStoredGroups();
    const nextStoredGroups = [
      ...storedGroups.filter(
        (group) => group.id !== selectedGroup.id,
      ),
      selectedGroup,
    ];

    saveStoredGroups(nextStoredGroups);
    saveStoredUser(nextUser);

    return nextUser;
  };

  const goToNextStepFromGroup = async () => {
    setAuthError("");
    setIsSubmitting(true);

    const selection = await getGroupSelection();

    if (!selection) {
      setIsSubmitting(false);
      return;
    }

    if (isGroupOnly) {
      const completedUser =
        await executeGroupSelection(
          selection,
          baseUser,
        );

      setIsSubmitting(false);

      if (!completedUser) {
        return;
      }

      setStoredLoginState(true);
      onComplete(completedUser);
      return;
    }

    setPendingGroupSelection(selection);
    setIsSubmitting(false);
    setStep(3);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const finishRegistration = async () => {
  const nextErrors: Record<string, string> = {};

  if (!gender) {
    nextErrors.gender =
      "性別を選択してください。";
  }

  if (!birthday) {
    nextErrors.birthday =
      "誕生日を入力してください。";
  } else {
    const birthdayDate = new Date(
      `${birthday}T00:00:00`,
    );

    if (birthdayDate > new Date()) {
      nextErrors.birthday =
        "正しい誕生日を入力してください。";
    }
  }

  if (!university.trim()) {
    nextErrors.university =
      "大学名を入力してください。";
  }

  if (!facultyDepartment.trim()) {
    nextErrors.facultyDepartment =
      "学部・学科を入力してください。";
  }

    if (!grade) {
    nextErrors.grade =
      "学年を選択してください。";
  }

  if (!generation.trim()) {
    nextErrors.generation =
      "何期生か入力してください。";
  } else if (
    !/^\d+$/.test(generation) ||
    Number(generation) < 1
  ) {
    nextErrors.generation =
      "何期生かを数字で入力してください。";
  }

  if (!address.trim()) {
    nextErrors.address =
      "住所を入力してください。";
  }

    setErrors(nextErrors);
  setAuthError("");

  if (Object.keys(nextErrors).length > 0) {
    return;
  }

  setIsSubmitting(true);

  const {
    data: authData,
    error: signUpError,
  } = await supabase.auth.signUp({
    email: email.trim(),
    password,
  });

  if (signUpError || !authData.user) {
    const alreadyRegistered =
      signUpError?.message
        .toLowerCase()
        .includes("already") ?? false;

    setAuthError(
      alreadyRegistered
        ? "このメールアドレスはすでに登録されています。"
        : "アカウントを登録できませんでした。",
    );

    setIsSubmitting(false);
    return;
  }

  if (!authData.session) {
  setAuthError(
    "メール確認が必要です。届いたメールを確認してからログインしてください。",
  );

  setIsSubmitting(false);
  return;
}

let uploadedAvatarUrl = "";

if (avatarFile) {
  const avatarUrl =
    await uploadAvatar(
      authData.user.id,
      avatarFile,
    );

  if (!avatarUrl) {
    setIsSubmitting(false);
    return;
  }

  uploadedAvatarUrl =
    avatarUrl;
}

const { error: profileError } =
    await supabase
      .from("profiles")
      .insert({
  id: authData.user.id,
  name: name.trim(),
  gender: gender as Gender,
  birthday,
  university: university.trim(),
  department:
    facultyDepartment.trim(),
  grade,
  generation:
    Number(generation),
  address:
    address.trim(),
  introduction:
    introduction.trim(),
  avatar_url:
    uploadedAvatarUrl || null,
});
      
  if (profileError) {
    await supabase.auth.signOut();

    setAuthError(
      `プロフィールを保存できませんでした：${profileError.message}`,
    );

    setIsSubmitting(false);
    return;
  }

  if (!pendingGroupSelection) {
    setAuthError(
      "グループ設定が見つかりません。前の画面から設定し直してください。",
    );
    setIsSubmitting(false);
    return;
  }

   const userBeforeGroup: AppUser = {
  ...baseUser,
  name: name.trim(),
  email: email.trim(),
  gender: gender as Gender,
  birthday,
  university: university.trim(),
  facultyDepartment:
    facultyDepartment.trim(),
  grade,
  generation,
  address:
    address.trim(),
  introduction:
    introduction.trim(),
  avatarUrl:
    uploadedAvatarUrl,
};

  const completedUser =
    await executeGroupSelection(
      pendingGroupSelection,
      userBeforeGroup,
    );

  if (!completedUser) {
    setIsSubmitting(false);
    return;
  }

  setStoredLoginState(true);
  setIsSubmitting(false);

  onComplete(completedUser);
};

  const goBack = () => {
    setErrors({});
    setSearchMessage("");

    if (step === 3) {
      setPendingGroupSelection(null);
      setStep(2);
      return;
    }

    if (step === 2 && !isGroupOnly) {
      setStep(1);
      return;
    }

    onCancel?.();
  };

  if (showWelcome) {
    return (
      <div className="onboarding-shell">
        <main className="welcome-page">
          <div className="welcome-logo">CS</div>

          <p className="welcome-label">
            CIRCLE SQUARE
          </p>

          <h1>
            サークル活動を、
            <br />
            もっと分かりやすく。
          </h1>

          <p className="welcome-description">
            予定の確認、出欠回答、メンバー管理を
            ひとつのアプリにまとめます。
          </p>

          <div className="welcome-feature-list">
            <div className="welcome-feature">
              <span className="welcome-feature-icon">
                🗓️
              </span>

              <div>
                <strong>予定をすぐ確認</strong>
                <small>
                  活動日や出欠の回答期限を確認できます
                </small>
              </div>
            </div>

            <div className="welcome-feature">
              <span className="welcome-feature-icon">
                ✅
              </span>

              <div>
                <strong>
                  出欠をかんたん回答
                </strong>
                <small>
                  出席・欠席・未定をスマホから登録
                </small>
              </div>
            </div>

            <div className="welcome-feature">
              <span className="welcome-feature-icon">
                👥
              </span>

              <div>
                <strong>
                  メンバーを一覧管理
                </strong>
                <small>
                  学年や自己紹介をメンバー間で共有
                </small>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="onboarding-primary-button"
            onClick={() => setShowWelcome(false)}
          >
            ログインして始める
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="onboarding-shell">
      <header className="onboarding-header">
        <button
          type="button"
          className="onboarding-back-button"
          onClick={goBack}
          aria-label="前の画面へ戻る"
        >
          ‹
        </button>

        <div>
          <p>サークルスクエア</p>
          <h1>
            {step === 1 &&
              (authMode === "login"
                ? "ログイン"
                : "アカウント情報")}

            {step === 2 &&
              "グループ設定"}

            {step === 3 &&
              "プロフィール設定"}
          </h1>
        </div>
      </header>

      <main className="onboarding-main">
        {!isGroupOnly &&
          authMode === "signup" && (
          <div className="step-indicator">
            {[1, 2, 3].map((stepNumber) => (
              <div
                key={stepNumber}
                className={
                  stepNumber <= step
                    ? "step-item active"
                    : "step-item"
                }
              >
                <span>{stepNumber}</span>

                <small>
                  {stepNumber === 1 &&
                    "基本情報"}

                  {stepNumber === 2 &&
                    "グループ"}

                  {stepNumber === 3 &&
                    "プロフィール"}
                </small>
              </div>
            ))}
          </div>
        )}

        {isGroupOnly && (
          <p className="group-only-label">
            グループの追加・参加
          </p>
        )}

        {step === 1 && (
  <section className="onboarding-card">
    <div className="auth-mode-tabs">
      <button
        type="button"
        className={
          authMode === "login"
            ? "active"
            : ""
        }
        onClick={() => {
          setAuthMode("login");
          setErrors({});
          setAuthError("");
        }}
      >
        ログイン
      </button>

      <button
        type="button"
        className={
          authMode === "signup"
            ? "active"
            : ""
        }
        onClick={() => {
          setAuthMode("signup");
          setErrors({});
          setAuthError("");
        }}
      >
        新規登録
      </button>
    </div>

    <div className="onboarding-card-heading">
      <p>
        {authMode === "login"
          ? "LOGIN"
          : "STEP 1"}
      </p>

      <h2>
        {authMode === "login"
          ? "アカウントにログイン"
          : "アカウントを作成"}
      </h2>

      <span>
        {authMode === "login"
          ? "登録したメールアドレスとパスワードを入力してください。"
          : "名前はメンバー一覧や出欠画面に表示されます。"}
      </span>
    </div>

    {authMode === "signup" && (
      <label className="onboarding-field">
        <span>名前</span>

        <input
          type="text"
          value={name}
          placeholder="例：山田 太郎"
          className={
            errors.name ? "has-error" : ""
          }
          onChange={(event) => {
            setName(event.target.value);
            clearError("name");
          }}
        />

        {errors.name && (
          <small className="field-error">
            {errors.name}
          </small>
        )}
      </label>
    )}

    <label className="onboarding-field">
      <span>メールアドレス</span>

      <input
        type="email"
        value={email}
        placeholder="example@email.com"
        autoComplete="email"
        className={
          errors.email ? "has-error" : ""
        }
        onChange={(event) => {
          setEmail(event.target.value);
          clearError("email");
          setAuthError("");
        }}
      />

      {errors.email && (
        <small className="field-error">
          {errors.email}
        </small>
      )}
    </label>

    <label className="onboarding-field">
      <span>パスワード</span>

      <input
        type="password"
        value={password}
        placeholder="6文字以上"
        autoComplete={
          authMode === "login"
            ? "current-password"
            : "new-password"
        }
        className={
          errors.password
            ? "has-error"
            : ""
        }
        onChange={(event) => {
          setPassword(event.target.value);
          clearError("password");
          setAuthError("");
        }}
      />

      {errors.password && (
        <small className="field-error">
          {errors.password}
        </small>
      )}
    </label>

    {authError && (
      <p className="auth-error">
        {authError}
      </p>
    )}

    <button
      type="button"
      className="onboarding-primary-button"
      disabled={isSubmitting}
      onClick={validateAccountInformation}
    >
      {isSubmitting
        ? "処理中..."
        : authMode === "login"
          ? "ログイン"
          : "次へ"}
    </button>
  </section>
)}

        {step === 2 && (
          <section className="onboarding-card">
            <div className="onboarding-card-heading">
              <p>
                {isGroupOnly
                  ? "GROUP"
                  : "STEP 2"}
              </p>

              <h2>
                グループとの関わり方を選択
              </h2>

              <span>
                管理者は新しいグループを作成できます。
              </span>
            </div>

            <div className="role-selector">
              <button
                type="button"
                className={
                  role === "admin"
                    ? "role-card selected"
                    : "role-card"
                }
                onClick={() => {
                  setRole("admin");
                  setErrors({});
                }}
              >
                <span className="role-icon">
                  👑
                </span>

                <strong>
                  管理者になる
                </strong>

                <small>
                  グループを作り、予定やメンバーを管理
                </small>
              </button>

              <button
                type="button"
                className={
                  role === "member"
                    ? "role-card selected"
                    : "role-card"
                }
                onClick={() => {
                  setRole("member");
                  setErrors({});
                }}
              >
                <span className="role-icon">
                  🙋
                </span>

                <strong>
                  メンバーとして参加
                </strong>

                <small>
                  既存のグループを探して参加
                </small>
              </button>
            </div>

            {errors.role && (
              <p className="section-error">
                {errors.role}
              </p>
            )}

            {role === "admin" && (
              <div className="role-detail-panel">
                <label className="onboarding-field">
                  <span>グループ名</span>

                  <input
                    type="text"
                    value={groupName}
                    placeholder="例：神戸大学テニスサークル"
                    className={
                      errors.groupName
                        ? "has-error"
                        : ""
                    }
                    onChange={(event) => {
                      setGroupName(
                        event.target.value,
                      );

                      clearError("groupName");
                    }}
                  />

                  {errors.groupName && (
                    <small className="field-error">
                      {errors.groupName}
                    </small>
                  )}
                </label>

                <label className="onboarding-field">
                  <span>
                    グループの説明（任意）
                  </span>

                  <textarea
                    value={groupDescription}
                    maxLength={120}
                    placeholder="活動内容や参加対象など"
                    onChange={(event) =>
                      setGroupDescription(
                        event.target.value,
                      )
                    }
                  />

                  <small className="field-count">
                    {groupDescription.length}/120
                  </small>
                </label>

                <p className="onboarding-note">
                  作成後にメンバー招待用のコードが自動で発行されます。
                </p>
              </div>
            )}

            {role === "member" && (
              <div className="role-detail-panel">
                <div className="join-method-tabs">
                  <button
                    type="button"
                    className={
                      joinMethod === "invite"
                        ? "active"
                        : ""
                    }
                    onClick={() => {
                      setJoinMethod("invite");
                      setErrors({});
                      setSearchMessage("");
                    }}
                  >
                    招待コード
                  </button>

                  <button
                    type="button"
                    className={
                      joinMethod === "search"
                        ? "active"
                        : ""
                    }
                    onClick={() => {
                      setJoinMethod("search");
                      setErrors({});
                    }}
                  >
                    グループ名で検索
                  </button>
                </div>

                {joinMethod === "invite" && (
                  <label className="onboarding-field">
                    <span>招待コード</span>

                    <input
                      type="text"
                      value={inviteCode}
                      placeholder="6文字の招待コード"
                      className={
                        errors.inviteCode
                          ? "has-error"
                          : ""
                      }
                      onChange={(event) => {
                        setInviteCode(
                          event.target.value
                            .toUpperCase(),
                        );

                        clearError("inviteCode");
                      }}
                    />

                    {errors.inviteCode && (
                      <small className="field-error">
                        {errors.inviteCode}
                      </small>
                    )}
                  </label>
                )}

                {joinMethod === "search" && (
                  <>
                    <div className="group-search-row">
                      <input
                        type="search"
                        value={searchWord}
                        placeholder="グループ名を入力"
                        onChange={(event) => {
                          setSearchWord(
                            event.target.value,
                          );

                          setSearchMessage("");
                          setSelectedGroupId("");
                          clearError(
                            "selectedGroup",
                          );
                        }}
                      />

                      <button
                        type="button"
                        onClick={searchGroups}
                        disabled={isSearching}
                       >
                         {isSearching ? "検索中" : "検索"}
                      </button>
                    </div>

                    {searchMessage && (
                      <p
                        className={
                          searchResults.length > 0
                            ? "search-message"
                            : "search-message error"
                        }
                      >
                        {searchMessage}
                      </p>
                    )}

                    {searchMessage &&
                      searchResults.length > 0 && (
                        <div className="group-result-list">
                          {searchResults.map(
                            (group) => (
                              <button
                                type="button"
                                key={group.id}
                                className={
                                  selectedGroupId ===
                                    group.id
                                    ? "group-result selected"
                                    : "group-result"
                                }
                                onClick={() => {
                                  setSelectedGroupId(
                                    group.id,
                                  );

                                  clearError(
                                    "selectedGroup",
                                  );
                                }}
                              >
                                <span className="group-result-icon">
                                  {group.name.charAt(0)}
                                </span>

                                <span className="group-result-text">
                                  <strong>
                                    {group.name}
                                  </strong>

                                  <small>
                                    {group.description ||
                                      "グループの説明はありません"}
                                  </small>
                                </span>

                                <span className="group-result-check">
                                  {selectedGroupId ===
                                    group.id
                                    ? "✓"
                                    : "›"}
                                </span>
                              </button>
                            ),
                          )}
                        </div>
                      )}

                    {errors.selectedGroup && (
                      <small className="field-error">
                        {errors.selectedGroup}
                      </small>
                    )}
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              className="onboarding-primary-button"
              disabled={isSubmitting}
              onClick={goToNextStepFromGroup}
            >
              {isSubmitting
                ? "処理中..."
                : isGroupOnly
                  ? "このグループを設定する"
                  : "次へ"}
            </button>
          </section>
        )}

        {step === 3 && (
          <section className="onboarding-card">
            <div className="onboarding-card-heading">
              <p>STEP 3</p>

              <h2>プロフィールを設定</h2>

              <span>
                すべての必須項目を入力してください。
              </span>
            </div>

<div className="onboarding-avatar-picker">
  <label className="onboarding-avatar-button">
    <div className="onboarding-avatar-preview">
      {avatarPreview ? (
        <img
          src={avatarPreview}
          alt="プロフィール画像"
        />
      ) : (
        <span>
          {name.trim().charAt(0) || "?"}
        </span>
      )}

      <div className="onboarding-avatar-camera">
        📷
      </div>
    </div>

    <input
      type="file"
      accept="image/*"
      onChange={handleAvatarChange}
    />
  </label>

  <strong>
    プロフィール画像
  </strong>

  <small>
    任意・タップして写真を選択
  </small>
</div>

<label className="onboarding-field">
  <span>性別</span>

              <select
                value={gender}
                className={
                  errors.gender
                    ? "has-error"
                    : ""
                }
                onChange={(event) => {
                  setGender(
                    event.target.value as
                    | Gender
                    | "",
                  );
                  clearError("gender");
                }}
              >
                <option value="">
                  選択してください
                </option>
                <option value="male">男性</option>
                <option value="female">女性</option>
              </select>

              {errors.gender && (
                <small className="field-error">
                  {errors.gender}
                </small>
              )}
            </label>

            <label className="onboarding-field">
              <span>誕生日</span>

              <input
                type="date"
                value={birthday}
                className={
                  errors.birthday
                    ? "has-error"
                    : ""
                }
                onChange={(event) => {
                  setBirthday(event.target.value);
                  clearError("birthday");
                }}
              />

              {errors.birthday && (
                <small className="field-error">
                  {errors.birthday}
                </small>
              )}
            </label>

            <label className="onboarding-field">
              <span>大学</span>

              <input
                type="text"
                value={university}
                placeholder="例：神戸大学"
                className={
                  errors.university
                    ? "has-error"
                    : ""
                }
                onChange={(event) => {
                  setUniversity(event.target.value);
                  clearError("university");
                }}
              />

              {errors.university && (
                <small className="field-error">
                  {errors.university}
                </small>
              )}
            </label>

            <label className="onboarding-field">
              <span>学部・学科</span>

              <input
                type="text"
                value={facultyDepartment}
                placeholder="例：工学部"
                className={
                  errors.facultyDepartment
                    ? "has-error"
                    : ""
                }
                onChange={(event) => {
                  setFacultyDepartment(
                    event.target.value,
                  );
                  clearError(
                    "facultyDepartment",
                  );
                }}
              />

              {errors.facultyDepartment && (
                <small className="field-error">
                  {errors.facultyDepartment}
                </small>
              )}
            </label>

            <label className="onboarding-field">
              <span>学年</span>

              <select
                value={grade}
                className={
                  errors.grade
                    ? "has-error"
                    : ""
                }
                onChange={(event) => {
                  setGrade(event.target.value);
                  clearError("grade");
                }}
              >
                <option value="">
                  選択してください
                </option>
                <option value="1年生">1年生</option>
                <option value="2年生">2年生</option>
                <option value="3年生">3年生</option>
                <option value="4年生">4年生</option>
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

                            {errors.grade && (
                <small className="field-error">
                  {errors.grade}
                </small>
              )}
            </label>

            <label className="onboarding-field">
              <span>何期生</span>

              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={3}
                value={generation}
                placeholder="例：14"
                className={
                  errors.generation
                    ? "has-error"
                    : ""
                }
                onChange={(event) => {
                  const numericValue =
                    event.target.value
                      .replace(/\D/g, "")
                      .slice(0, 3);

                  setGeneration(numericValue);
                  clearError("generation");
                }}
              />

              {errors.generation && (
                <small className="field-error">
                  {errors.generation}
                </small>
              )}
            </label>

            <label className="onboarding-field">
              <span>住所</span>

              <input
                type="text"
                value={address}
                placeholder="例：兵庫県神戸市"
                className={
                  errors.address
                    ? "has-error"
                    : ""
                }
                onChange={(event) => {
                  setAddress(
                    event.target.value,
                  );
                  clearError("address");
                }}
              />

              {errors.address && (
                <small className="field-error">
                  {errors.address}
                </small>
              )}
            </label>

            <label className="onboarding-field">
              <span>自己紹介（任意）</span>

              <textarea
                value={introduction}
                maxLength={150}
                placeholder="趣味や担当などを自由に入力"
                onChange={(event) =>
                  setIntroduction(
                    event.target.value,
                  )
                }
              />

              <small className="field-count">
                {introduction.length}/150
              </small>
            </label>

            {authError && (
  <p className="auth-error">
    {authError}
  </p>
)}

<button
  type="button"
  className="onboarding-primary-button"
  disabled={isSubmitting}
  onClick={finishRegistration}
>
  {isSubmitting
    ? "登録中..."
    : "設定を保存して始める"}
</button>

          </section>
        )}

      </main>
    </div>
  );
}

export default OnboardingFlow;