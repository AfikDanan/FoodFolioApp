import React, { useRef, useState } from "react";
import { View, Text, TextInput, Image, TouchableOpacity, StyleSheet, Alert } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ExpoImagePicker from "expo-image-picker";
import { insertCategory } from "../../util/database";
import { F, G, SCREEN_PAD } from "../../constants/theme";

const AddCategoryScreen = ({ navigation }) => {
  const [categoryName, setCategoryName] = useState("");
  const [categoryImage, setCategoryImage] = useState("");
  const saving = useRef(false); // a ref, so a second tap in the same frame is ignored too

  const pickImage = async () => {
    const perm = await ExpoImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const result = await ExpoImagePicker.launchImageLibraryAsync({ quality: 0.8 });
    if (!result.canceled) setCategoryImage(result.assets[0].uri);
  };

  const fail = (message) => Alert.alert("שגיאה", message, [{ text: "אישור" }]);

  const handleSaveCategory = async () => {
    if (saving.current) return;
    const name = categoryName.trim();
    if (!name) return fail("נא להזין שם קטגוריה");
    saving.current = true;
    try {
      const { success } = await insertCategory(name, categoryImage);
      if (success) navigation.goBack();
      else fail("לא הצלחנו לשמור את הקטגוריה. נסו שוב");
    } catch (error) {
      console.warn("Error saving category:", error);
      fail("לא הצלחנו לשמור את הקטגוריה. נסו שוב");
    } finally {
      saving.current = false;
    }
  };

  return (
    <View style={styles.container}>
      <TextInput
        value={categoryName}
        placeholder="שם קטגוריה"
        placeholderTextColor={G.label3}
        onChangeText={setCategoryName}
        style={styles.input}
      />
      <TouchableOpacity activeOpacity={0.85} style={styles.photo} onPress={pickImage}>
        {categoryImage ? (
          <Image source={{ uri: categoryImage }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <>
            <Ionicons name="image-outline" size={30} color={G.label2} />
            <Text style={styles.photoText}>תמונה (לא חובה)</Text>
          </>
        )}
      </TouchableOpacity>
      <TouchableOpacity activeOpacity={0.9} style={styles.button} onPress={handleSaveCategory}>
        <Text style={styles.buttonText}>שמור</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: G.bg, padding: SCREEN_PAD, gap: 16 },
  input: {
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: G.sep,
    backgroundColor: G.surface,
    paddingHorizontal: 14,
    fontFamily: F.body,
    fontSize: 16,
    color: G.label,
  },
  photo: {
    height: 180,
    borderRadius: 20,
    backgroundColor: G.fill,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: G.sepStrong,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    overflow: "hidden",
  },
  photoText: { fontFamily: F.semi, fontSize: 14, color: G.label2 },
  button: {
    height: 54,
    borderRadius: 16,
    backgroundColor: G.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { fontFamily: F.semi, fontSize: 16, color: G.white },
});

export default AddCategoryScreen;
