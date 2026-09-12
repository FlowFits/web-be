class User {
  constructor(id, email, fullName, role, avatarUrl, fcmToken, createdAt, updatedAt) {
    this.id = id;
    this.email = email;
    this.fullName = fullName;
    this.role = role;
    this.avatarUrl = avatarUrl;
    this.fcmToken = fcmToken;
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
  }

  toJSON() {
    return {
      id: this.id,
      email: this.email,
      fullName: this.fullName,
      role: this.role,
      avatarUrl: this.avatarUrl,
      fcmToken: this.fcmToken,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}

module.exports = User;