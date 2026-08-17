import { useEffect, useState } from "react";

export type NewScheduleData = {
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
  responseStart: string;
  responseDeadline: string;
};

type ScheduleFormMode = "create" | "edit";

type ScheduleFormProps = {
  onSave: (data: NewScheduleData) => void;
  onCancel: () => void;
  mode?: ScheduleFormMode;
  initialData?: NewScheduleData;
  onDelete?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
};

type ScheduleErrors = Partial<
  Record<keyof NewScheduleData, string>
>;

const emptyScheduleData: NewScheduleData = {
  title: "",
  date: "",
  startTime: "",
  endTime: "",
  location: "",
  description: "",
  responseStart: "",
  responseDeadline: "",
};

function ScheduleForm({
  onSave,
  onCancel,
  mode = "create",
  initialData,
  onDelete,
  onDirtyChange,
}: ScheduleFormProps) {
  const isEditMode = mode === "edit";

  const initialFormData =
    initialData ?? emptyScheduleData;

  const [formData, setFormData] =
    useState<NewScheduleData>(
      initialFormData,
    );

  const [errors, setErrors] =
    useState<ScheduleErrors>({});

  const isDirty = (
    Object.keys(
      emptyScheduleData,
    ) as (keyof NewScheduleData)[]
  ).some(
    (field) =>
      formData[field] !==
      initialFormData[field],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [
    isDirty,
    onDirtyChange,
  ]);

  const updateField = (
    field: keyof NewScheduleData,
    value: string,
  ) => {
    setFormData((currentData) => ({
      ...currentData,
      [field]: value,
    }));

    setErrors((currentErrors) => {
      const nextErrors = {
        ...currentErrors,
      };

      delete nextErrors[field];

      return nextErrors;
    });
  };

  const validateForm = () => {
    const nextErrors: ScheduleErrors = {};

    if (!formData.title.trim()) {
      nextErrors.title =
        "予定名を入力してください。";
    }

    if (!formData.date) {
      nextErrors.date =
        "開催日を入力してください。";
    }

    if (!formData.startTime) {
      nextErrors.startTime =
        "開始時間を入力してください。";
    }

    if (!formData.endTime) {
      nextErrors.endTime =
        "終了時間を入力してください。";
    }

    if (
      formData.startTime &&
      formData.endTime &&
      formData.endTime <= formData.startTime
    ) {
      nextErrors.endTime =
        "終了時間は開始時間より後にしてください。";
    }

    if (!formData.location.trim()) {
      nextErrors.location =
        "場所を入力してください。";
    }

    if (!formData.responseStart) {
      nextErrors.responseStart =
        "回答開始日時を入力してください。";
    }

    if (!formData.responseDeadline) {
      nextErrors.responseDeadline =
        "回答期限を入力してください。";
    }

    if (
      formData.responseStart &&
      formData.responseDeadline &&
      new Date(formData.responseDeadline).getTime() <=
      new Date(formData.responseStart).getTime()
    ) {
      nextErrors.responseDeadline =
        "回答期限は回答開始日時より後にしてください。";
    }

    setErrors(nextErrors);

    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (!validateForm()) {
      return;
    }

    onSave({
      ...formData,
      title: formData.title.trim(),
      location: formData.location.trim(),
      description:
        formData.description.trim(),
    });
  };

  return (
    <section className="schedule-form-page">
      <form
        className="schedule-create-form"
        onSubmit={handleSubmit}
      >
        <div className="schedule-form-heading">
          <p>
            {isEditMode
              ? "EDIT SCHEDULE"
              : "NEW SCHEDULE"}
          </p>

          <h2>
            {isEditMode
              ? "予定を編集"
              : "新しい予定を登録"}
          </h2>

          <span>
            {isEditMode
              ? "登録済みの予定内容を変更できます。"
              : "サークル活動の予定と出欠回答期間を設定します。"}
          </span>
        </div>

        <section className="schedule-form-section">
          <div className="schedule-section-heading">
            <span className="schedule-section-icon">
              🗓️
            </span>

            <div>
              <h3>予定の基本情報</h3>
              <p>
                予定名と開催日を設定してください
              </p>
            </div>
          </div>

          <label className="schedule-form-field">
            <span>予定名</span>

            <input
              type="text"
              className={`schedule-form-input ${errors.title
                  ? "schedule-field-error"
                  : ""
                }`}
              value={formData.title}
              placeholder="例：夏季練習"
              onChange={(event) =>
                updateField(
                  "title",
                  event.target.value,
                )
              }
            />

            {errors.title && (
              <small className="schedule-error-message">
                {errors.title}
              </small>
            )}
          </label>

          <label className="schedule-form-field">
            <span>開催日</span>

            <input
              type="date"
              className={`schedule-form-input ${errors.date
                  ? "schedule-field-error"
                  : ""
                }`}
              value={formData.date}
              onChange={(event) =>
                updateField(
                  "date",
                  event.target.value,
                )
              }
            />

            {errors.date && (
              <small className="schedule-error-message">
                {errors.date}
              </small>
            )}
          </label>
        </section>

        <section className="schedule-form-section">
          <div className="schedule-section-heading">
            <span className="schedule-section-icon">
              🕒
            </span>

            <div>
              <h3>時間と場所</h3>
              <p>
                活動時間と集合場所を設定してください
              </p>
            </div>
          </div>

          <div className="schedule-time-fields">
            <label className="schedule-form-field">
              <span>開始時間</span>

              <input
                type="time"
                className={`schedule-form-input ${errors.startTime
                    ? "schedule-field-error"
                    : ""
                  }`}
                value={formData.startTime}
                onChange={(event) =>
                  updateField(
                    "startTime",
                    event.target.value,
                  )
                }
              />

              {errors.startTime && (
                <small className="schedule-error-message">
                  {errors.startTime}
                </small>
              )}
            </label>

            <label className="schedule-form-field">
              <span>終了時間</span>

              <input
                type="time"
                className={`schedule-form-input ${errors.endTime
                    ? "schedule-field-error"
                    : ""
                  }`}
                value={formData.endTime}
                onChange={(event) =>
                  updateField(
                    "endTime",
                    event.target.value,
                  )
                }
              />

              {errors.endTime && (
                <small className="schedule-error-message">
                  {errors.endTime}
                </small>
              )}
            </label>
          </div>

          <label className="schedule-form-field">
            <span>場所</span>

            <input
              type="text"
              className={`schedule-form-input ${errors.location
                  ? "schedule-field-error"
                  : ""
                }`}
              value={formData.location}
              placeholder="例：市民体育館"
              onChange={(event) =>
                updateField(
                  "location",
                  event.target.value,
                )
              }
            />

            {errors.location && (
              <small className="schedule-error-message">
                {errors.location}
              </small>
            )}
          </label>
        </section>

        <section className="schedule-form-section">
          <div className="schedule-section-heading">
            <span className="schedule-section-icon">
              ⏰
            </span>

            <div>
              <h3>出欠回答期間</h3>
              <p>
                メンバーが回答できる期間を設定します
              </p>
            </div>
          </div>

          <label className="schedule-form-field">
            <span>回答開始日時</span>

            <input
              type="datetime-local"
              className={`schedule-form-input ${errors.responseStart
                  ? "schedule-field-error"
                  : ""
                }`}
              value={formData.responseStart}
              onChange={(event) =>
                updateField(
                  "responseStart",
                  event.target.value,
                )
              }
            />

            {errors.responseStart && (
              <small className="schedule-error-message">
                {errors.responseStart}
              </small>
            )}
          </label>

          <label className="schedule-form-field">
            <span>回答期限</span>

            <input
              type="datetime-local"
              className={`schedule-form-input ${errors.responseDeadline
                  ? "schedule-field-error"
                  : ""
                }`}
              value={
                formData.responseDeadline
              }
              onChange={(event) =>
                updateField(
                  "responseDeadline",
                  event.target.value,
                )
              }
            />

            {errors.responseDeadline && (
              <small className="schedule-error-message">
                {errors.responseDeadline}
              </small>
            )}
          </label>
        </section>

        <section className="schedule-form-section">
          <div className="schedule-section-heading">
            <span className="schedule-section-icon">
              📝
            </span>

            <div>
              <h3>予定の詳細</h3>
              <p>
                持ち物や注意事項などを入力できます
              </p>
            </div>
          </div>

          <label className="schedule-form-field">
            <span>予定の詳細</span>

            <textarea
              className="schedule-form-input"
              value={formData.description}
              maxLength={300}
              placeholder="予定についての説明を入力してください"
              onChange={(event) =>
                updateField(
                  "description",
                  event.target.value,
                )
              }
            />

            <small className="schedule-optional-message">
              入力しなくても登録できます
            </small>
          </label>
        </section>

        <div className="schedule-form-actions">
          <button
            type="button"
            className="schedule-cancel-button"
            onClick={onCancel}
          >
            キャンセル
          </button>

          <button
            type="submit"
            className="create-schedule-button"
          >
            {isEditMode
              ? "変更を保存する"
              : "予定を登録する"}
          </button>
        </div>

        {isEditMode && onDelete && (
          <button
            type="button"
            className="delete-schedule-button"
            onClick={onDelete}
          >
            この予定を削除する
          </button>
        )}
      </form>
    </section>
  );
}

export default ScheduleForm;
